# Publishing Firestore rules automatically (no key)

After this one-time setup, every change to `firestore.rules` (or `firestore.indexes.json`)
that reaches `main` is published to Firebase by GitHub Actions
(`.github/workflows/deploy-firestore-rules.yml`). There is no key file: GitHub gets a
short-lived Google login for each run, and only for runs from this repository's `main` branch.
Everything below works from a phone or tablet browser.

## 1. Google Cloud Shell (about 5 minutes)

1. Open **console.cloud.google.com** signed in with the Google account that owns the Firebase
   project, and pick project **legend2000007**. On a tablet, if a page looks cut off, use your
   browser's "Request desktop site".
2. Tap the **Activate Cloud Shell** icon (`>_`, top right). A terminal opens at the bottom.
3. Paste the whole block below and press Enter. If it asks to authorize, tap **Authorize**.

```bash
PROJECT_ID=legend2000007
SA=github-rules-deployer@$PROJECT_ID.iam.gserviceaccount.com
gcloud config set project $PROJECT_ID
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com
gcloud iam service-accounts create github-rules-deployer --display-name="GitHub rules deployer"
for r in roles/firebaserules.admin roles/datastore.indexAdmin roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding $PROJECT_ID --member="serviceAccount:$SA" --role=$r --condition=None
done
gcloud iam workload-identity-pools create github --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers create-oidc legendlink --location=global --workload-identity-pool=github \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
  --attribute-condition="assertion.repository=='legend200711/LegendLink-Frontend' && assertion.ref=='refs/heads/main'"
PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
gcloud iam service-accounts add-iam-policy-binding $SA --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/legend200711/LegendLink-Frontend"
echo; echo "GCP_WORKLOAD_PROVIDER = projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/legendlink"
echo "GCP_SERVICE_ACCOUNT   = $SA"
```

4. The last two lines it prints are the two values for step 2. Long-press to copy each one.
   They are not secrets.

The deploy account can only manage Firestore rules and indexes. It cannot read or change
any user data.

## 2. GitHub (about 2 minutes)

1. Open the repository on github.com. On a tablet, use "Request desktop site" if the
   **Settings** tab is hidden.
2. **Settings → Secrets and variables → Actions → Variables** tab (not Secrets)
   → **New repository variable**, twice:
   - Name `GCP_WORKLOAD_PROVIDER`, value: the `projects/…/providers/legendlink` line.
   - Name `GCP_SERVICE_ACCOUNT`, value: `github-rules-deployer@legend2000007.iam.gserviceaccount.com`.

## 3. Publish now and check

1. **Actions** tab → **Deploy Firestore rules** → **Run workflow** → branch `main` → **Run workflow**.
2. A green check means the rules on `main` are live (Firebase console → Firestore Database →
   Rules shows the new publish time).

From then on it happens by itself whenever the rules change on `main`.

## If something goes wrong

- **"already exists"** when re-running the Cloud Shell block: that piece was made the first
  time. Carry on; the rest still runs.
- **Workflow fails with "Permission denied" or "unauthorized_client"**: check the two GitHub
  variables were copied exactly, and that the run was on `main`.
- The older method (a `FIREBASE_SERVICE_ACCOUNT` key secret) still works if it is ever set,
  but the keyless variables take priority.
