import http.server
import socketserver
import json
import urllib.request
import urllib.parse

class WebhookHandler(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        content_length = int(self.headers['Content-Length'])
        post_data = self.rfile.read(content_length)
        data = json.loads(post_data.decode('utf-8'))
        
        model_name = data.get('modelName', 'default-model')
        data_path = data.get('dataPath', '/data')
        
        workflow = {
            "apiVersion": "argoproj.io/v1alpha1",
            "kind": "Workflow",
            "metadata": {
                "generateName": "training-workflow-"
            },
            "spec": {
                "entrypoint": "main",
                "arguments": {
                    "parameters": [
                        {"name": "modelName", "value": model_name},
                        {"name": "dataPath", "value": data_path}
                    ]
                },
                "templates": [
                    {
                        "name": "main",
                        "steps": [
                            [{"name": "train", "template": "training"}]
                        ]
                    },
                    {
                        "name": "training",
                        "container": {
                            "image": "python:3.9",
                            "command": ["python", "-c"],
                            "args": [f"print('Training model: {model_name}'); print('Data path: {data_path}')"]
                        }
                    }
                ]
            }
        }
        
        try:
            url = "http://localhost:8001/apis/argoproj.io/v1alpha1/namespaces/flow-c/workflows"
            headers = {
                'Content-Type': 'application/json',
            }
            req = urllib.request.Request(url, data=json.dumps(workflow).encode(), headers=headers, method='POST')
            response = urllib.request.urlopen(req)
            response_data = response.read().decode()
            
            self.send_response(201)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'message': 'Workflow triggered'}).encode())
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'error', 'message': str(e)}).encode())

PORT = 8080
with socketserver.TCPServer(("", PORT), WebhookHandler) as httpd:
    print(f"Serving webhook at port {PORT}")
    httpd.serve_forever()