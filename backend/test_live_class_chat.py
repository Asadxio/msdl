import re
from pathlib import Path

RULES = Path(__file__).resolve().parents[1] / "firestore.rules"


def _extract_live_class_write_rule() -> str:
    text = RULES.read_text(encoding="utf-8")
    marker = "function isValidLiveClassWrite()"
    start = text.index(marker)
    end = text.find("\n    function ", start + len(marker))
    return text[start:end]


def _extract_live_class_messages_block() -> str:
    text = RULES.read_text(encoding="utf-8")
    marker = "match /messages/{messageId} {"
    start = text.index(marker)
    # Find matching closing block for /messages/{messageId}
    end = text.find("\n    }\n\n    match /legal_audit_events", start)
    return text[start:end]


def test_live_class_chat_settings_in_valid_write():
    write_body = _extract_live_class_write_rule()

    # Allowed keys verification
    assert "'chat_enabled'" in write_body
    assert "'muted_chat_uids'" in write_body
    assert "'pinned_message_id'" in write_body
    assert "'pinned_announcement'" in write_body
    assert "'announcement_updated_at_ms'" in write_body

    # Type & constraint checks
    assert "request.resource.data.chat_enabled is bool" in write_body
    assert "request.resource.data.muted_chat_uids is list" in write_body
    assert "request.resource.data.muted_chat_uids.size() <= 200" in write_body
    assert "pinned_message_id == null" in write_body
    assert "request.resource.data.pinned_message_id.size() <= 128" in write_body
    assert "pinned_announcement == null" in write_body
    assert "request.resource.data.pinned_announcement.size() <= 500" in write_body
    assert "request.resource.data.announcement_updated_at_ms is number" in write_body


def test_live_class_messages_read_permission():
    messages_block = _extract_live_class_messages_block()

    assert "allow read: if canReadLiveClassData(liveClassDoc(classId).data);" in messages_block


def test_live_class_messages_create_strict_schema():
    messages_block = _extract_live_class_messages_block()

    # Allowed keys
    assert "hasOnlyAllowedKeys(request.resource.data," in messages_block
    for field in [
        "id", "class_id", "organization_id", "sender_id", "sender_name", "sender_role",
        "text", "is_announcement", "is_pinned", "is_deleted", "created_at", "updated_at"
    ]:
        assert f"'{field}'" in messages_block

    # Identity and scope bounds
    assert "request.resource.data.class_id == classId" in messages_block
    assert "request.resource.data.sender_id == request.auth.uid" in messages_block
    assert "request.resource.data.organization_id == liveClassOrgId(liveClassDoc(classId).data)" in messages_block
    assert "request.resource.data.text is string" in messages_block
    assert "request.resource.data.text.size() > 0" in messages_block
    assert "request.resource.data.text.size() <= 2000" in messages_block
    assert "request.resource.data.sender_name.size() <= 100" in messages_block
    assert "request.resource.data.is_deleted == false" in messages_block
    assert "request.resource.data.created_at is timestamp" in messages_block


def test_live_class_messages_moderation_and_permissions():
    messages_block = _extract_live_class_messages_block()

    # Teacher bypass vs student restrictions
    assert "isLiveClassTeacherOrAdmin(liveClassDoc(classId).data)" in messages_block
    assert "liveClassDoc(classId).data.get('chat_enabled', true) == true" in messages_block
    assert "!(request.auth.uid in liveClassDoc(classId).data.get('muted_chat_uids', []))" in messages_block
    assert "request.resource.data.get('is_announcement', false) == false" in messages_block
    assert "request.resource.data.get('is_pinned', false) == false" in messages_block


def test_live_class_messages_update_and_delete():
    messages_block = _extract_live_class_messages_block()

    # Update: teacher moderation OR author soft delete
    assert "allow update: if (" in messages_block
    assert "request.auth.uid == resource.data.sender_id" in messages_block
    assert "affectedKeys().hasOnly(['is_deleted', 'updated_at'])" in messages_block
    assert "request.resource.data.is_deleted == true" in messages_block

    # Delete: teachers, admins, or super admin
    assert "allow delete: if isLiveClassTeacherOrAdmin(liveClassDoc(classId).data) || isSuperAdmin();" in messages_block


if __name__ == "__main__":
    test_live_class_chat_settings_in_valid_write()
    test_live_class_messages_read_permission()
    test_live_class_messages_create_strict_schema()
    test_live_class_messages_moderation_and_permissions()
    test_live_class_messages_update_and_delete()
    print("All live class chat tests passed!")

