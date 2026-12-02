from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator


class LoginRequest(BaseModel):
    email: str | None = None
    phone: str | None = None
    password: str


class RegisterRequest(BaseModel):
    email: str | None = None
    phone: str | None = None
    password: str
    role: str = "analyst"



class UserPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    email: str
    role: str
    phone: str | None = None


class ResolveResponse(BaseModel):
    found: bool
    name: str | None = None
    upi_id: str | None = None
    phone: str | None = None
    bank_name: str | None = None


class RiskFeatures(BaseModel):
    model_config = ConfigDict(extra="forbid")
    new_device: bool = False
    international: bool = False
    tx_24h: int = Field(1, ge=0, le=1000)
    distance_km: float = Field(0, ge=0, le=40075)
    hour: int = Field(12, ge=0, le=23)


class PredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    transaction_id: str = Field(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9_-]+$")
    amount_minor: int = Field(ge=0, le=10**14)
    currency: str = Field(min_length=3, max_length=3)
    occurred_at: datetime
    merchant_category: str | None = Field(None, max_length=100)
    features: RiskFeatures = Field(default_factory=RiskFeatures)

    @field_validator("currency")
    @classmethod
    def currency_code(cls, value: str) -> str:
        code = value.upper()
        if not code.isascii() or not code.isalpha():
            raise ValueError("currency must be a 3-letter ISO-style code")
        return code

    @field_validator("occurred_at")
    @classmethod
    def require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("occurred_at must include a UTC offset, e.g. +00:00")
        return value


class PredictionResponse(BaseModel):
    transaction_id: str
    prediction_id: str
    risk_probability: float | None = None
    anomaly_score: float | None = None
    risk_index: float = Field(ge=0, le=100)
    risk_tier: Literal["LOW", "MEDIUM", "HIGH"]
    reasons: list[str]
    model_version: str
    requires_review: bool
    demo_only: bool = True


class AlertUpdate(BaseModel):
    status: Literal["in_review", "resolved", "dismissed"]
    notes: str | None = Field(None, max_length=10000)


class BankAccountCreate(BaseModel):
    bank_name: str = Field(min_length=2, max_length=80)
    account_number: str = Field(min_length=8, max_length=20, pattern=r"^[0-9]+$")
    ifsc_code: str = Field(min_length=11, max_length=11, pattern=r"^[A-Za-z]{4}0[A-Za-z0-9]{6}$")
    account_holder_name: str = Field(min_length=2, max_length=120)
    upi_id: str | None = Field(None, max_length=120)
    upi_pin: str = Field(min_length=4, max_length=6, pattern=r"^[0-9]+$")
    initial_balance_minor: int = Field(default=2500000, ge=0, le=10**12)


class BankAccountPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    bank_name: str
    account_number_last4: str
    ifsc_code: str
    account_holder_name: str
    upi_id: str
    balance_minor: int
    is_primary: bool
    created_at: datetime


class BalanceCheckRequest(BaseModel):
    upi_pin: str = Field(min_length=4, max_length=6, pattern=r"^[0-9]+$")


class PaymentCreateRequest(BaseModel):
    source_account_id: str
    payment_mode: Literal["qr", "upi", "bank_account", "self_transfer", "bill_pay"]
    recipient_name: str = Field(min_length=1, max_length=120)
    recipient_upi_id: str | None = Field(None, max_length=120)
    recipient_phone: str | None = Field(None, max_length=15)
    recipient_account_number: str | None = Field(None, max_length=20)
    recipient_ifsc: str | None = Field(None, max_length=11)
    amount_minor: int = Field(gt=0, le=10**11)
    currency: str = Field(default="INR", min_length=3, max_length=3)
    note: str | None = Field(None, max_length=200)
    upi_pin: str = Field(min_length=4, max_length=6, pattern=r"^[0-9]+$")
    merchant_category: str | None = Field(default="p2p_transfer", max_length=100)
    features: RiskFeatures = Field(default_factory=RiskFeatures)


class PaymentPublic(BaseModel):
    id: str
    transaction_id: str
    payment_mode: str
    recipient_name: str
    recipient_upi_id: str | None = None
    recipient_account_last4: str | None = None
    recipient_ifsc: str | None = None
    amount_minor: int
    currency: str
    note: str | None = None
    status: str
    utr_number: str
    risk_index: float
    risk_tier: str
    reasons: list[str]
    created_at: datetime
