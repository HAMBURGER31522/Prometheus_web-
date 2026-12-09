"""Offline unit tests for Douyin KuKuTool envelope encryption, decoding, and SQLite migration."""

import base64
import hashlib
import json
from unittest.mock import Mock, patch

import pytest
from Cryptodome.Cipher import AES
from Cryptodome.Util.Padding import pad
from prometheus import paths
from prometheus.ingest.douyin import (
    FIELDS,
    RESPONSE_KEY,
    TRANSLATION,
    KukuToolClient,
    KukuToolError,
    decode_result,
    make_envelope,
    pick_primary_video_url,
)
from prometheus.library import db, items


def _encode_wire(raw: bytes) -> str:
    rev_map = {ord(dst): ord(src) for src, dst in zip(
        "ZYXABCDEFGHIJKLMNOPQRSTUVWzyxabcdefghijklmnopqrstuvw9876543210-_",
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",
    )}
    b64 = base64.b64encode(raw).decode("ascii").translate(rev_map)
    flipped = "".join(b64[i:i + 8][::-1] for i in range(0, len(b64), 8))
    return "".join(chr(ord(c) ^ 90) for c in flipped)


def test_aes_gcm_request_envelope_roundtrip():
    ticket = {FIELDS["key"]: "ticket-key", FIELDS["seed"]: "ticket-seed"}
    params = {
        "requestURL": "20.1、谐波抑制 https://v.douyin.com/fCnpbGwLxuQ/",
        "qualityTier": "standard",
    }
    env = make_envelope(params, ticket)
    key = hashlib.sha256(b"ticket-key:ticket-seed").digest()
    iv = base64.b64decode(env[FIELDS["iv"]])
    raw = base64.b64decode(env[FIELDS["payload"]])
    cipher = AES.new(key, AES.MODE_GCM, nonce=iv)
    decrypted = cipher.decrypt_and_verify(raw[:-16], raw[-16:])
    assert json.loads(decrypted.decode("utf-8")) == params
    assert TRANSLATION  # keep translation table covered


def test_decode_encrypted_response_payload():
    expected = {"title": "正序分量与负序分量", "url": "https://cdn.example.com/v.mp4", "type": "video"}
    key = hashlib.sha256(RESPONSE_KEY).digest()
    iv = b"0123456789abcdef"
    cipher = AES.new(key, AES.MODE_CBC, iv=iv)
    encrypted = cipher.encrypt(pad(json.dumps(expected, ensure_ascii=False).encode("utf-8"), 16))
    wire = {
        "status": 0,
        "encrypt": True,
        "iv": _encode_wire(iv),
        "data": _encode_wire(encrypted),
    }
    assert decode_result(wire) == expected
    assert pick_primary_video_url(expected) == "https://cdn.example.com/v.mp4"


def test_paid_tier_is_never_purchased(tmp_path):
    client = KukuToolClient(tmp_path / "session.json")
    ok_get = Mock(status_code=200)
    ok_get.raise_for_status = Mock()
    client.session.get = Mock(return_value=ok_get)
    quote_resp = Mock(status_code=200, ok=True)
    quote_resp.json.return_value = {
        "success": True,
        "data": {"tiers": {"standard": {"chargeCost": 2}}},
    }
    with patch.object(client.session, "post", return_value=quote_resp), pytest.raises(KukuToolError, match="paid points"):
        client.parse("https://v.douyin.com/fCnpbGwLxuQ/", quality="standard")


def test_sqlite_accepts_and_migrates_douyin_platform(tmp_path):
    paths.init_data_dir(tmp_path)
    # Simulate an older v6 DB that only allowed ('bilibili','youtube')
    legacy_sql = db.SCHEMA_V1.replace(
        "CHECK (platform IN ('bilibili','youtube','douyin'))",
        "CHECK (platform IN ('bilibili','youtube'))",
    )
    conn = db.connect(tmp_path)
    conn.executescript(legacy_sql)
    conn.commit()
    conn.close()

    # init_db must migrate the CHECK constraint in-place so 'douyin' inserts cleanly
    db.init_db(tmp_path)
    item_id = items.create_item(
        tmp_path,
        platform="douyin",
        video_id="7702450987398647050",
        source_url="https://www.douyin.com/video/7702450987398647050",
        figures=1,
    )
    stored = items.get_item(tmp_path, item_id)
    assert stored["platform"] == "douyin"
    assert stored["video_id"] == "7702450987398647050"
