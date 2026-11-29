import os

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test")

from server import _allows_legacy_course_access, _enrollment_doc_id, _is_active_enrollment, _is_live_class_member


class FakeSnapshot:
    def __init__(self, data=None):
        self._data = data
        self.exists = data is not None

    def to_dict(self):
        return dict(self._data or {})


class FakeDocument:
    def __init__(self, store, doc_id):
        self.store = store
        self.id = doc_id

    def get(self):
        return FakeSnapshot(self.store.get(self.id))


class FakeCollection:
    def __init__(self, store):
        self.store = store

    def document(self, doc_id):
        return FakeDocument(self.store, doc_id)


class FakeDb:
    def __init__(self, enrollments, users=None, organization_memberships=None):
        self.enrollments = enrollments
        # Users store: by default, all test users are approved students in 'mslb-main'
        self.users = users or {}
        self.organization_memberships = organization_memberships or {}

    def collection(self, name):
        if name == "enrollments":
            return FakeCollection(self.enrollments)
        if name == "users":
            return FakeCollection(self.users)
        if name == "organization_memberships":
            return FakeCollection(self.organization_memberships)
        # Allow any other collection to return an empty store
        return FakeCollection({})


def test_canonical_enrollment_doc_id_is_user_course():
    assert _enrollment_doc_id(" student_uid ", " course_123 ") == "student_uid:course_123"


def test_active_enrollment_predicate_requires_user_course_and_active_status():
    assert _is_active_enrollment({"user_id": "student_uid", "course_id": "course_123", "status": "active"}, "student_uid", "course_123") is True
    assert _is_active_enrollment({"user_id": "student_uid", "course_id": "course_123", "status": "pending"}, "student_uid", "course_123") is False
    assert _is_active_enrollment({"user_id": "other", "course_id": "course_123", "status": "active"}, "student_uid", "course_123") is False
    assert _is_active_enrollment({"user_id": "student_uid", "course_id": "other", "status": "active"}, "student_uid", "course_123") is False


def test_enrolled_before_class_creation_can_join_without_student_ids(monkeypatch):
    enrollments = {
        "student_uid:course_123": {"user_id": "student_uid", "course_id": "course_123", "status": "active", "source": "admin"}
    }
    import server
    monkeypatch.setattr(server, "firebase_db", FakeDb(enrollments))

    assert _is_live_class_member("student_uid", "student", {"course_id": "course_123", "student_ids": []}) is True


def test_enrolled_after_class_creation_can_join_without_student_ids(monkeypatch):
    # The class snapshot remains stale (student_ids is empty), but the canonical
    # enrollment document created after class start is now sufficient.
    enrollments = {
        "student_uid:course_123": {"user_id": "student_uid", "course_id": "course_123", "status": "active", "source": "admin"}
    }
    import server
    monkeypatch.setattr(server, "firebase_db", FakeDb(enrollments))

    stale_live_class = {"course_id": "course_123", "student_ids": []}
    assert _is_live_class_member("student_uid", "student", stale_live_class) is True


def test_admin_manual_enrollment_can_join(monkeypatch):
    enrollments = {
        "student_uid:course_123": {"user_id": "student_uid", "course_id": "course_123", "status": "active", "source": "admin"}
    }
    import server
    monkeypatch.setattr(server, "firebase_db", FakeDb(enrollments))

    assert _is_live_class_member("student_uid", "student", {"course_id": "course_123"}) is True


def test_payment_enrollment_can_join(monkeypatch):
    enrollments = {
        "student_uid:course_123": {"user_id": "student_uid", "course_id": "course_123", "status": "active", "source": "payment", "payment_id": "pay_1"}
    }
    import server
    monkeypatch.setattr(server, "firebase_db", FakeDb(enrollments))

    assert _is_live_class_member("student_uid", "student", {"course_id": "course_123"}) is True


def test_legacy_live_class_without_enrollment_source_uses_course_access(monkeypatch):
    import server
    monkeypatch.setattr(server, "firebase_db", FakeDb({}))

    assert _is_live_class_member("student_uid", "student", {"course_id": "course_123", "student_ids": []}) is True


def test_enrollment_source_enrollments_keeps_missing_enrollment_denied(monkeypatch):
    import server
    monkeypatch.setattr(server, "firebase_db", FakeDb({}))

    assert _is_live_class_member("student_uid", "student", {"course_id": "course_123", "enrollment_source": "enrollments"}) is False


def test_inactive_enrollment_does_not_fall_back_to_legacy_course_access(monkeypatch):
    enrollments = {
        "student_uid:course_123": {"user_id": "student_uid", "course_id": "course_123", "status": "pending"}
    }
    import server
    monkeypatch.setattr(server, "firebase_db", FakeDb(enrollments))

    assert _is_live_class_member("student_uid", "student", {"course_id": "course_123"}) is False


def test_legacy_course_access_is_students_only():
    assert _allows_legacy_course_access({"course_id": "course_123"}) is True
    assert _allows_legacy_course_access({"course_id": "course_123", "enrollment_source": "enrollments"}) is False
