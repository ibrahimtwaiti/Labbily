"""Local P12 source map and empty SQLite tick. No app config or external data needed."""
import ast
from collections import Counter
import json
import os
from pathlib import Path
import sqlite3
import statistics
import tempfile
import time
from unittest.mock import patch


def inventory(root):
    imports = {}
    routes = {}
    for file in sorted(root.glob('*.py')):
        tree = ast.parse(file.read_text())
        deps = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and node.level == 1:
                deps.update([node.module] if node.module else [a.name for a in node.names])
            if not isinstance(node, (ast.AsyncFunctionDef, ast.FunctionDef)):
                continue
            for dec in node.decorator_list:
                if not isinstance(dec, ast.Call) or not isinstance(dec.func, ast.Attribute):
                    continue
                method = dec.func.attr
                if method not in ('get', 'put', 'delete', 'patch', 'post') or not dec.args:
                    continue
                path = dec.args[0]
                if not isinstance(path, ast.Constant) or not isinstance(path.value, str):
                    continue
                routes[f'{method.upper()} {path.value}'] = {
                    'handler': f'{file.stem}.{node.name}',
                    'dependencies': [ast.unparse(d) for d in node.args.defaults
                                     if isinstance(d, ast.Call) and ast.unparse(d.func) == 'Depends'],
                    'dict_body': any(isinstance(a.annotation, ast.Name) and a.annotation.id == 'dict'
                                     for a in node.args.args),
                    'transactions': sum(isinstance(n, ast.Call) and ast.unparse(n.func) == 'transaction'
                                        for n in ast.walk(node)),
                }
        imports[file.stem] = sorted(deps)
    return {'imports': imports, 'routes': routes}


def idle_tick():
    with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {
        'LABBILY_ENV': 'development', 'LABBILY_LOCAL_ONLY': '1', 'LABBILY_DB': tmp + '/empty.sqlite3'
    }, clear=True):
        from labbily import db, jobs
        if db.postgres() or Path(db.path()).parent != Path(tmp):
            raise RuntimeError('Isolated SQLite required')
        db.initialize()
        connect = sqlite3.connect
        counts = Counter()

        def trace(sql):
            counts[sql.split()[0].upper()] += 1

        def measured(*args, **kwargs):
            conn = connect(*args, **kwargs)
            conn.set_trace_callback(trace)
            counts['connections'] += 1
            return conn

        samples, cpu = [], []
        with patch.object(sqlite3, 'connect', measured):
            for _ in range(21):
                counts.clear()
                start = time.perf_counter()
                started_cpu = time.process_time()
                result = jobs.tick()
                cpu.append((time.process_time() - started_cpu) * 1000)
                samples.append(round((time.perf_counter() - start) * 1000, 2))
                if result['processed']:
                    raise RuntimeError('Unexpected work in empty database')
        return {'queues': list(result['queues']), 'last_counts': dict(counts),
                'first_ms': samples[0], 'median_ms': statistics.median(samples[1:]),
                'cpu_median_ms': round(statistics.median(cpu[1:]), 3),
                'p95_ms': sorted(samples[1:])[18]}


if __name__ == '__main__':
    print(json.dumps({**inventory(Path('labbily')), 'idle': idle_tick()}, indent=2))
