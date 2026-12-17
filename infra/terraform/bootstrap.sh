#!/bin/sh
# One-time step before Terraform: the bucket that holds its state. GCS locks the state natively.
# Usage: bootstrap.sh <project-id> <region>
set -eu
bucket="$1-tfstate"
gcloud services enable storage.googleapis.com cloudresourcemanager.googleapis.com serviceusage.googleapis.com --project "$1"
gcloud storage buckets describe "gs://$bucket" --project "$1" >/dev/null 2>&1 ||
  gcloud storage buckets create "gs://$bucket" --project "$1" --location "$2" \
    --uniform-bucket-level-access --public-access-prevention
gcloud storage buckets update "gs://$bucket" --versioning
echo "tofu init -backend-config=bucket=$bucket"
