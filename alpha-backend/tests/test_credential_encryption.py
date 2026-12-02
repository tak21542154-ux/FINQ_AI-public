"""Regression tests for customer broker/exchange credential protection."""

import os

import pytest

from app.core.encryption import generate_encryption_key
from app.models.broker_credential import BrokerCredential
from app.models.exchange_credential import ExchangeCredential


@pytest.fixture(autouse=True)
def credential_key(monkeypatch):
    monkeypatch.setenv("ENCRYPTION_KEY", generate_encryption_key())


@pytest.mark.parametrize("model", [BrokerCredential, ExchangeCredential])
def test_credentials_use_authenticated_encryption_not_base64(model):
    plaintext = "customer-secret-api-key"

    ciphertext = model.encrypt(plaintext)

    assert ciphertext != plaintext
    assert plaintext not in ciphertext
    assert model.decrypt(ciphertext) == plaintext


@pytest.mark.parametrize("model", [BrokerCredential, ExchangeCredential])
def test_credential_decryption_rejects_legacy_plain_or_base64_values(model):
    # A decoding failure must be visible.  Returning arbitrary input or a
    # base64-decoded string would silently turn an encryption incident into a
    # live broker authentication attempt.
    with pytest.raises(Exception):
        model.decrypt("Y3VzdG9tZXItc2VjcmV0LWFwaS1rZXk=")

