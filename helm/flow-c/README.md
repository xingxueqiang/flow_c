# Flow-C Helm Chart

This Helm chart deploys the Flow-C infrastructure stack, including:
- **Argo Workflows** - Workflow orchestration engine
- **MinIO** - Artifact storage
- **PostgreSQL** - Database for Temporal (optional)
- **Elasticsearch** - Search for Temporal (optional)
- **Temporal** - Workflow management platform (optional)

## Prerequisites

- Kubernetes 1.20+
- Helm 3.x

## Installation

```bash
# Add the chart repository (or use local)
helm repo add flow-c ./helm/flow-c

# Install the chart
helm install flow-c ./helm/flow-c --namespace flow-c --create-namespace

# Or with custom values
helm install flow-c ./helm/flow-c --namespace flow-c --create-namespace -f values.yaml
```

## Configuration

### Values

| Parameter | Description | Default |
|-----------|-------------|---------|
| `global.namespace` | Global namespace for all resources | `flow-c` |
| `minio.enabled` | Enable MinIO | `true` |
| `minio.accessKey` | MinIO access key | `admin` |
| `minio.secretKey` | MinIO secret key | `password` |
| `minio.buckets` | List of buckets to create | `[argo-artifacts, argo-workflows, algo-models, edge-data]` |
| `argo.workflows.enabled` | Enable Argo Workflows | `true` |
| `argo.workflows.server.enabled` | Enable Argo Server UI | `true` |
| `temporal.enabled` | Enable Temporal | `true` |

## Access Services

### MinIO Console
```
http://localhost:9001
```

### Argo Workflows UI
```
http://localhost:2746
```

### Temporal Web UI
```
http://localhost:8088
```

## Uninstallation

```bash
helm uninstall flow-c --namespace flow-c
kubectl delete namespace flow-c
```

## Structure

```
helm/flow-c/
 Chart.yaml          # Chart metadata
 values.yaml         # Default configuration
 templates/          # Kubernetes manifests
     namespace.yaml
     minio.yaml
     argo-workflows.yaml
```
