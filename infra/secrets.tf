# ==============================================================================
# Secret Manager
#
# Everything the API needs but must never appear in the repo, in Terraform
# outputs, or in a GitHub Actions log. Cloud Run mounts these as env vars by
# reference, so the values are resolved at instance start and never pass through
# the deploy pipeline.
# ==============================================================================

locals {
  secrets = {
    db-password        = random_password.db.result
    jwt-access-secret  = random_password.jwt_access.result
    jwt-refresh-secret = random_password.jwt_refresh.result
  }

  # Secrets whose value is not Terraform's to know. The container is created
  # here so the API can be wired to it and so the permissions are managed in
  # one place; the value is put in by hand, with gcloud or in the console, and
  # Terraform is deliberately never told what it is.
  #
  # The API treats an empty one as "this feature is off" — with no embedding
  # key, lectures are not indexed and search falls back to matching words. See
  # EYE-32.
  external_secrets = toset(["openai-api-key"])
}

resource "google_secret_manager_secret" "external" {
  for_each  = local.external_secrets
  secret_id = each.key

  replication {
    auto {}
  }
}

# A placeholder version, so the Cloud Run reference resolves on the very first
# apply rather than failing to start an instance. Replaced by the real key
# with `gcloud secrets versions add`; ignored here forever after, or every
# apply would quietly put the placeholder back.
resource "google_secret_manager_secret_version" "external_placeholder" {
  for_each    = google_secret_manager_secret.external
  secret      = each.value.id
  secret_data = " "

  lifecycle {
    ignore_changes = [secret_data]
  }
}

resource "google_secret_manager_secret_iam_member" "api_external_access" {
  for_each  = google_secret_manager_secret.external
  secret_id = each.value.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.api.email}"
}

resource "random_password" "jwt_access" {
  length  = 64
  special = false # hex-ish is plenty of entropy at this length and survives any env encoding
}

resource "random_password" "jwt_refresh" {
  length  = 64
  special = false
}

resource "google_secret_manager_secret" "this" {
  for_each  = local.secrets
  secret_id = each.key

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "this" {
  for_each    = local.secrets
  secret      = google_secret_manager_secret.this[each.key].id
  secret_data = each.value
}

# The API's runtime identity is the only principal that may read them.
resource "google_secret_manager_secret_iam_member" "api_access" {
  for_each  = google_secret_manager_secret.this
  secret_id = each.value.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.api.email}"
}
