import re
from pathlib import Path

FIRESTORE_RULES = Path(__file__).resolve().parents[1] / "firestore.rules"
STORAGE_RULES = Path(__file__).resolve().parents[1] / "storage.rules"


def _extract_function_body(rules_text: str, func_name: str) -> str:
    marker = f"function {func_name}"
    start = rules_text.index(marker)
    # Find next top-level function or match block
    next_func = rules_text.find("\n    function ", start + len(marker))
    next_match = rules_text.find("\n    match ", start + len(marker))
    candidates = [idx for idx in [next_func, next_match] if idx != -1]
    end = min(candidates) if candidates else len(rules_text)
    return rules_text[start:end]


def _extract_match_block(rules_text: str, match_path: str) -> str:
    marker = f"match {match_path}"
    start = rules_text.index(marker)
    # Find next match block at same indentation level
    next_match = rules_text.find("\n    match ", start + len(marker))
    end = next_match if next_match != -1 else len(rules_text)
    return rules_text[start:end]


# ==============================================================================
# 1. Firestore Rules - canReadRecordingData
# ==============================================================================

def test_firestore_can_read_recording_data_enforces_purdah_and_enrollment():
    text = FIRESTORE_RULES.read_text(encoding="utf-8")
    body = _extract_function_body(text, "canReadRecordingData")

    # SuperAdmin / Owner bypass
    assert "isOwner()" in body
    assert "'super_admin'" in body

    # Tenant isolation
    assert "isMemberOfOrg(recordingOrgId(data))" in body

    # Teacher / Admin can access all recordings in tenant
    assert "userDoc(request.auth.uid).role in ['teacher', 'assistant_teacher', 'admin', 'super_admin']" in body

    # Students MUST have active course enrollment
    assert "hasActiveEnrollmentForCourse(data.course_id)" in body

    # Students CANNOT access soft-deleted recordings
    assert "(!('is_deleted' in data) || data.is_deleted == false)" in body

    # Students CANNOT access unpublished recordings (Purdah Protection)
    assert "data.is_published == true" in body
    assert "data.get('status', '') == 'published'" in body
    assert "data.get('recording_status', '') == 'published'" in body


# ==============================================================================
# 2. Firestore Rules - isValidRecordingPayload Schema Bounds
# ==============================================================================

def test_firestore_is_valid_recording_payload_schema():
    text = FIRESTORE_RULES.read_text(encoding="utf-8")
    body = _extract_function_body(text, "isValidRecordingPayload")

    # Ensure Stage E keys exist in allowed keys
    stage_e_fields = [
        "is_published", "is_deleted", "file_name", "recording_status",
        "visibility", "duration_sec", "size_bytes", "uploaded_at", "published_at"
    ]
    for field in stage_e_fields:
        assert f"'{field}'" in body, f"Expected '{field}' in isValidRecordingPayload"

    # Type & constraint checks
    assert "request.resource.data.is_published is bool" in body
    assert "request.resource.data.is_deleted is bool" in body
    assert "request.resource.data.recording_status in ['ready'" in body
    assert "'uploaded'" in body and "'published'" in body
    assert "request.resource.data.visibility in ['private', 'enrolled_students']" in body
    assert "request.resource.data.duration_sec >= 0" in body
    assert "request.resource.data.size_bytes >= 0" in body


# ==============================================================================
# 3. Firestore Rules - match /recordings/{recordingId}
# ==============================================================================

def test_firestore_recordings_match_block():
    text = FIRESTORE_RULES.read_text(encoding="utf-8")
    block = _extract_match_block(text, "/recordings/{recordingId}")

    assert "allow read: if canReadRecordingData(resource.data);" in block
    assert "allow create: if canCreateRecording(request.resource.data);" in block
    assert "allow update: if canUpdateRecording(resource.data, request.resource.data);" in block
    assert "allow delete: if canDeleteRecording(resource.data);" in block


# ==============================================================================
# 4. Storage Rules - isSafeRecordingUpload Size & Mime Guardrails
# ==============================================================================

def test_storage_is_safe_recording_upload():
    text = STORAGE_RULES.read_text(encoding="utf-8")
    body = _extract_function_body(text, "isSafeRecordingUpload")

    assert "request.resource != null" in body
    assert "request.resource.size > 0" in body
    assert "request.resource.size <= 209715200" in body  # Exactly 200MB limit
    for mime in ["audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/mpeg", "audio/webm"]:
        assert f"'{mime}'" in body, f"Expected mime '{mime}' in isSafeRecordingUpload"


# ==============================================================================
# 5. Storage Rules - Multi-Tenant Scoped Course Recordings Match Block
# ==============================================================================

def test_storage_scoped_recordings_permissions():
    text = STORAGE_RULES.read_text(encoding="utf-8")
    block = _extract_match_block(text, "/organizations/{orgId}/courses/{courseId}/recordings/{classId}/{fileName}")

    # Read: superAdmin, tenant teacher/admin, or enrolled student
    assert "isSuperAdmin()" in block
    assert "isTenantMember(orgId)" in block
    assert "isTenantTeacherOrAdmin(orgId)" in block
    assert "hasActiveEnrollmentForCourse(courseId)" in block

    # Write: teacher/admin only + safe upload check
    assert "isSafeRecordingUpload()" in block


if __name__ == "__main__":
    test_firestore_can_read_recording_data_enforces_purdah_and_enrollment()
    test_firestore_is_valid_recording_payload_schema()
    test_firestore_recordings_match_block()
    test_storage_is_safe_recording_upload()
    test_storage_scoped_recordings_permissions()
    print("All recording rule tests passed!")

