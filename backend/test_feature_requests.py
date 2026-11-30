from pathlib import Path
import pytest

FIRESTORE_RULES = Path(__file__).resolve().parents[1] / "firestore.rules"
STORAGE_RULES = Path(__file__).resolve().parents[1] / "storage.rules"


def _feature_suggestions_block() -> str:
    text = FIRESTORE_RULES.read_text(encoding="utf-8")
    marker = "match /feature_suggestions/{id}"
    start = text.index(marker)
    next_match = text.find("\n    match /fatawa_questions/{questionId}", start)
    end = next_match if next_match != -1 else len(text)
    return text[start:end]


def test_feature_suggestions_read_rule_allows_owner_and_admins():
    block = _feature_suggestions_block()
    assert "allow read: if isSuperAdmin()" in block
    assert "|| isTenantAdmin(resourceOrgId())" in block
    assert "resource.data.userId == request.auth.uid" in block


def test_feature_suggestions_create_rule_enforces_auth_and_field_restrictions():
    block = _feature_suggestions_block()
    assert "allow create: if isApprovedVerifiedUser()" in block
    assert "isMemberOfOrg(requestOrgId())" in block
    assert "request.resource.data.userId == request.auth.uid" in block
    assert "request.resource.data.title.size() <= 160" in block
    assert "request.resource.data.description.size() <= 4000" in block
    assert "request.resource.data.status in ['pending', 'new']" in block
    assert "!('adminResponse' in request.resource.data)" in block
    assert "!('adminNotes' in request.resource.data)" in block


def test_feature_suggestions_update_rule_restricted_to_admins_with_immutable_fields():
    block = _feature_suggestions_block()
    assert "allow update: if (isSuperAdmin() || (isTenantAdmin(resourceOrgId()) && requestOrgId() == resourceOrgId()))" in block
    assert "request.resource.data.userId == resource.data.userId" in block
    assert "requestOrgId() == resourceOrgId()" in block
    assert "request.resource.data.createdAt == resource.data.createdAt" in block
    assert "adminResponse" in block
    assert "adminNotes" in block


def test_feature_suggestions_subcollections_history_and_notes():
    block = _feature_suggestions_block()
    # History audit subcollection
    assert "match /history/{historyId}" in block
    assert "allow update, delete: if false;" in block
    assert "get(/databases/$(database)/documents/feature_suggestions/$(id)).data.userId == request.auth.uid" in block

    # Admin private notes subcollection
    assert "match /admin_notes/{noteId}" in block
    assert "allow read, write: if isSuperAdmin() || isTenantAdmin(resourceOrgId());" in block


def test_storage_rules_feature_suggestions_screenshot_partition():
    text = STORAGE_RULES.read_text(encoding="utf-8")
    marker = "match /organizations/{orgId}/feature_suggestions/{userId}/{requestId}/{fileName}"
    assert marker in text

    start = text.index(marker)
    end = text.find("\n    }", start) + 6
    block = text[start:end]

    assert "allow read: if isSuperAdmin()" in block
    assert "request.auth.uid == userId || isTenantTeacherOrAdmin(orgId)" in block
    assert "allow create: if isApprovedVerifiedUser()" in block
    assert "isTenantMember(orgId)" in block
    assert "request.auth.uid == userId" in block
    assert "isSafeImageUpload(10485760)" in block


if __name__ == "__main__":
    test_feature_suggestions_read_rule_allows_owner_and_admins()
    test_feature_suggestions_create_rule_enforces_auth_and_field_restrictions()
    test_feature_suggestions_update_rule_restricted_to_admins_with_immutable_fields()
    test_feature_suggestions_subcollections_history_and_notes()
    test_storage_rules_feature_suggestions_screenshot_partition()
    print("All feature request tests passed!")

