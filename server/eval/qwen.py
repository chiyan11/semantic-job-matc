"""Local, single-input OpenAI-compatible endpoint for the B04 synthetic evaluation."""

import hashlib
import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

MODEL = "Qwen3-Embedding-0.6B-q4-c25a394-256"
root = Path(sys.argv[1])


def verified(name, digest):
    path = root / name
    with path.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != digest:
            raise ValueError(f"unexpected file version: {name}")
    return str(path)


tokenizer = Tokenizer.from_file(verified("tokenizer.json", "def76fb086971c7867b829c23a26261e38d9d74e02139253b38aeb9df8b4b50a"))
options = ort.SessionOptions()
options.intra_op_num_threads = 4
session = ort.InferenceSession(
    verified("model_q4.onnx", "8be554b37368134c3f38613c6f6ad0b7bb5f3a6465ab87574dbc0dcf24daa428"),
    options, providers=["CPUExecutionProvider"],
)
empty_cache = {i.name: np.empty((1, 8, 0, 128), dtype=np.float32)
               for i in session.get_inputs() if i.name.startswith("past_key_values.")}


def embed(text):
    ids = np.array([tokenizer.encode(text).ids], dtype=np.int64)
    if ids.size > 512:
        raise ValueError("sample too long")
    hidden, = session.run(["last_hidden_state"], {
        "input_ids": ids, "attention_mask": np.ones_like(ids),
        "position_ids": np.arange(ids.size, dtype=np.int64)[None, :], **empty_cache,
    })
    vector = hidden[0, -1, :256]
    return (vector / np.linalg.norm(vector)).tolist()


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/v1/embeddings":
            return self.send_error(404)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 65536:
                return self.send_error(413)
            req = json.loads(self.rfile.read(size))
            if not isinstance(req, dict) or req.get("model") != MODEL or not isinstance(req.get("input"), list):
                return self.send_error(400)
            text, = req["input"]
            if not isinstance(text, str) or not text.strip():
                return self.send_error(400)
            data = json.dumps({"model": MODEL, "data": [{"index": 0, "embedding": embed(text)}]}, allow_nan=False).encode()
        except ValueError:
            return self.send_error(400)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


with HTTPServer(("127.0.0.1", 18563), Handler) as server:
    print(f"Ready: {MODEL} at http://127.0.0.1:18563/v1", flush=True)
    server.serve_forever()
