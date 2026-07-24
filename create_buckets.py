import urllib3

http = urllib3.PoolManager()

url = "http://localhost:9000"
username = "admin"
password = "password"

buckets = ["argo-artifacts", "algo-models", "edge-data"]

for bucket in buckets:
    resp = http.request(
        "PUT",
        f"{url}/{bucket}",
        headers={"Content-Type": "application/xml"},
        body="<CreateBucketConfiguration xmlns=\"http://s3.amazonaws.com/doc/2006-03-01/\"><LocationConstraint>us-east-1</LocationConstraint></CreateBucketConfiguration>",
        auth=(username, password)
    )
    print(f"{bucket}: {resp.status}")

print("\nDone")
