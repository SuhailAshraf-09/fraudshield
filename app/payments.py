"""Payment & Bank Account routes integrated with FraudShield risk scoring."""
import base64
import hashlib
import json
import os
import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_db
from .models import Alert, BankAccount, PaymentRecord, Prediction, Transaction, User
from .risk import MODEL_VERSION, assess
from .schemas import (
    BalanceCheckRequest,
    BankAccountCreate,
    BankAccountPublic,
    PaymentCreateRequest,
    PaymentPublic,
    PredictionRequest,
)
from .security import current_user, hash_password, issue_token

router = APIRouter(prefix="/api/v1", tags=["Payments & Banking"])

_OTP_STORE: dict[str, tuple[str, float]] = {}


@router.post("/auth/otp/request")
def request_otp(phone: str = Query(..., min_length=10, max_length=15)):
    cleaned = "".join(c for c in phone if c.isdigit())[-10:]
    if len(cleaned) != 10:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Valid 10-digit phone number required")
    code = f"{secrets.randbelow(900000) + 100000}"
    _OTP_STORE[cleaned] = (code, datetime.now(timezone.utc).timestamp() + 300)
    return {"status": "sent", "phone": f"+91{cleaned}", "demo_otp": code}


@router.post("/auth/otp/verify")
def verify_otp(phone: str = Query(...), otp: str = Query(...), db: Session = Depends(get_db)):
    cleaned = "".join(c for c in phone if c.isdigit())[-10:]
    entry = _OTP_STORE.get(cleaned)
    if not entry or entry[0] != otp.strip() or datetime.now(timezone.utc).timestamp() > entry[1]:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired OTP")
    _OTP_STORE.pop(cleaned, None)
    pseudo_email = f"{cleaned}@phone.fraudshield.pay"
    user = db.scalar(select(User).where(User.email == pseudo_email))
    if not user:
        user = User(email=pseudo_email, role="analyst", password_hash=hash_password(secrets.token_urlsafe(16)))
        db.add(user)
        db.commit()
        db.refresh(user)
    return issue_token(user)


def _hash_pin(pin: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", pin.encode(), salt, 100_000)
    return f"pin_sha256${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def _verify_pin(pin: str, stored: str) -> bool:
    try:
        algo, salt, digest = stored.split("$")
        if algo != "pin_sha256":
            return False
        actual = hashlib.pbkdf2_hmac("sha256", pin.encode(), base64.b64decode(salt), 100_000)
        return secrets.compare_digest(actual, base64.b64decode(digest))
    except (ValueError, TypeError):
        return False


@router.get("/bank-accounts", response_model=list[BankAccountPublic])
def list_bank_accounts(db: Session = Depends(get_db), user: User = Depends(current_user)):
    rows = db.scalars(
        select(BankAccount)
        .where(BankAccount.user_id == user.id)
        .order_by(BankAccount.is_primary.desc(), BankAccount.created_at.desc())
    ).all()
    return rows


@router.post("/bank-accounts", response_model=BankAccountPublic, status_code=status.HTTP_201_CREATED)
def add_bank_account(body: BankAccountCreate, db: Session = Depends(get_db), user: User = Depends(current_user)):
    existing = db.scalars(select(BankAccount).where(BankAccount.user_id == user.id)).all()
    bank_slug = "".join(c for c in body.bank_name.lower() if c.isalnum())[:8] or "bank"
    if body.upi_id:
        upi_id = body.upi_id.strip().lower()
    elif user.phone:
        # UPI-app style: mobile number based VPA (e.g. 9876543210@hdfcbank)
        upi_id = f"{user.phone}@{bank_slug}"
    else:
        upi_id = f"{user.email.split('@')[0]}.{body.account_number[-4:]}@{bank_slug}"

    if db.scalar(select(BankAccount).where(BankAccount.upi_id == upi_id)):
        raise HTTPException(status.HTTP_409_CONFLICT, "UPI ID already registered")

    acc = BankAccount(
        user_id=user.id,
        bank_name=body.bank_name.strip(),
        account_number_last4=body.account_number[-4:],
        account_number_hash=hashlib.sha256(body.account_number.encode()).hexdigest(),
        ifsc_code=body.ifsc_code.upper(),
        account_holder_name=body.account_holder_name.strip(),
        upi_id=upi_id,
        balance_minor=body.initial_balance_minor,
        pin_hash=_hash_pin(body.upi_pin),
        is_primary=len(existing) == 0,
    )
    db.add(acc)
    db.commit()
    db.refresh(acc)
    return acc


@router.patch("/bank-accounts/{account_id}/primary", response_model=BankAccountPublic)
def set_primary_account(account_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    acc = db.get(BankAccount, account_id)
    if not acc or acc.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bank account not found")
    for row in db.scalars(select(BankAccount).where(BankAccount.user_id == user.id)).all():
        row.is_primary = row.id == account_id
    db.commit()
    db.refresh(acc)
    return acc


@router.delete("/bank-accounts/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_bank_account(account_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    acc = db.get(BankAccount, account_id)
    if not acc or acc.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bank account not found")
    db.delete(acc)
    db.commit()


@router.post("/bank-accounts/{account_id}/balance")
def check_balance(account_id: str, body: BalanceCheckRequest, db: Session = Depends(get_db), user: User = Depends(current_user)):
    acc = db.get(BankAccount, account_id)
    if not acc or acc.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bank account not found")
    if not _verify_pin(body.upi_pin, acc.pin_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect UPI PIN")
    return {"account_id": acc.id, "bank_name": acc.bank_name, "balance_minor": acc.balance_minor, "currency": "INR"}


@router.post("/payments/send", response_model=PaymentPublic, status_code=status.HTTP_201_CREATED)
def send_payment(body: PaymentCreateRequest, db: Session = Depends(get_db), user: User = Depends(current_user)):
    acc = db.get(BankAccount, body.source_account_id)
    if not acc or acc.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Source bank account not found")
    if not _verify_pin(body.upi_pin, acc.pin_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect UPI PIN")
    if acc.balance_minor < body.amount_minor:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Insufficient bank balance")

    now = datetime.now(timezone.utc)
    tx_id = f"PAY_{now.strftime('%Y%m%d%H%M%S')}_{secrets.token_hex(3).upper()}"
    utr = f"UTR{now.strftime('%y%m%d')}{secrets.token_hex(5).upper()}"

    pred_req = PredictionRequest(
        transaction_id=tx_id,
        amount_minor=body.amount_minor,
        currency=body.currency.upper(),
        occurred_at=now,
        merchant_category=body.merchant_category or body.payment_mode,
        features=body.features,
    )
    risk_index, tier, reasons = assess(pred_req)

    tx = Transaction(
        id=tx_id,
        amount_minor=body.amount_minor,
        currency=body.currency.upper(),
        occurred_at=now,
        merchant_category=pred_req.merchant_category,
        features_json=body.features.model_dump_json(),
    )
    prediction = Prediction(
        transaction_id=tx_id,
        risk_index=risk_index,
        risk_tier=tier,
        reasons_json=json.dumps(reasons),
        model_version=MODEL_VERSION,
        requires_review=tier in {"MEDIUM", "HIGH"},
    )
    payment_status = "flagged" if tier == "HIGH" else "completed"
    acc.balance_minor -= body.amount_minor

    # Resolve recipient: mobile number (UPI-app style) or UPI ID, then credit
    # their linked bank account (enables account-to-account testing across devices).
    def _norm_phone(value: str | None) -> str | None:
        if not value:
            return None
        digits = "".join(ch for ch in value if ch.isdigit())
        if len(digits) == 12 and digits.startswith("91"):
            digits = digits[2:]
        elif len(digits) == 11 and digits.startswith("0"):
            digits = digits[1:]
        return digits or None

    target: BankAccount | None = None
    if body.recipient_phone:
        recipient_phone = _norm_phone(body.recipient_phone)
        target_user = db.scalar(select(User).where(User.phone == recipient_phone)) if recipient_phone else None
        if target_user:
            target = db.scalar(
                select(BankAccount).where(BankAccount.user_id == target_user.id, BankAccount.is_primary.is_(True))
            ) or db.scalar(select(BankAccount).where(BankAccount.user_id == target_user.id))
            if target and not body.recipient_upi_id:
                body.recipient_upi_id = target.upi_id
    elif body.recipient_upi_id:
        target = db.scalar(
            select(BankAccount).where(BankAccount.upi_id == body.recipient_upi_id.strip().lower())
        )
    if target and target.id != acc.id:
        target.balance_minor += body.amount_minor

    record = PaymentRecord(
        transaction_id=tx_id,
        user_id=user.id,
        source_account_id=acc.id,
        payment_mode=body.payment_mode,
        recipient_name=body.recipient_name.strip(),
        recipient_upi_id=body.recipient_upi_id.strip().lower() if body.recipient_upi_id else None,
        recipient_account_last4=body.recipient_account_number[-4:] if body.recipient_account_number else None,
        recipient_ifsc=body.recipient_ifsc.upper() if body.recipient_ifsc else None,
        amount_minor=body.amount_minor,
        currency=body.currency.upper(),
        note=body.note,
        status=payment_status,
        utr_number=utr,
    )

    db.add(tx)
    db.add(prediction)
    if prediction.requires_review:
        db.add(Alert(transaction_id=tx_id, status="open", priority=tier.lower(), notes=f"Payment {utr} to {body.recipient_name}"))
    db.add(record)
    db.commit()
    db.refresh(record)

    return PaymentPublic(
        id=record.id,
        transaction_id=record.transaction_id,
        payment_mode=record.payment_mode,
        recipient_name=record.recipient_name,
        recipient_upi_id=record.recipient_upi_id,
        recipient_account_last4=record.recipient_account_last4,
        recipient_ifsc=record.recipient_ifsc,
        amount_minor=record.amount_minor,
        currency=record.currency,
        note=record.note,
        status=record.status,
        utr_number=record.utr_number,
        risk_index=risk_index,
        risk_tier=tier,
        reasons=reasons,
        created_at=record.created_at,
    )


@router.get("/payments/history", response_model=list[PaymentPublic])
def payment_history(limit: int = Query(50, ge=1, le=100), db: Session = Depends(get_db), user: User = Depends(current_user)):
    rows = db.scalars(
        select(PaymentRecord)
        .where(PaymentRecord.user_id == user.id)
        .order_by(PaymentRecord.created_at.desc())
        .limit(limit)
    ).all()
    result: list[PaymentPublic] = []
    for r in rows:
        pred = db.scalar(select(Prediction).where(Prediction.transaction_id == r.transaction_id))
        result.append(
            PaymentPublic(
                id=r.id,
                transaction_id=r.transaction_id,
                payment_mode=r.payment_mode,
                recipient_name=r.recipient_name,
                recipient_upi_id=r.recipient_upi_id,
                recipient_account_last4=r.recipient_account_last4,
                recipient_ifsc=r.recipient_ifsc,
                amount_minor=r.amount_minor,
                currency=r.currency,
                note=r.note,
                status=r.status,
                utr_number=r.utr_number,
                risk_index=pred.risk_index if pred else 0.0,
                risk_tier=pred.risk_tier if pred else "LOW",
                reasons=json.loads(pred.reasons_json) if pred else [],
                created_at=r.created_at,
            )
        )
    return result
