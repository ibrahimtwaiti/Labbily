"""Summarize one or more JSON recordings from benchmark_navigation.cjs."""
import argparse
import json
import math
import statistics
from pathlib import Path


def percentile(values, fraction=0.75):
    values = sorted(values)
    if values:
        return round(values[math.ceil(fraction * len(values)) - 1], 2)
    return None


def summarize(recording):
    journeys = recording['journeys']
    steps = [step for journey in journeys for step in journey['transitions']]
    cold = [journey['cold'] for journey in journeys]
    # A retained document reports cumulative observations. Count its final snapshot once.
    snapshots = []
    for journey in journeys:
        snapshots.append(journey['cold'])
        for step in journey['transitions']:
            if step['documents']:
                snapshots.append(step['documentMetrics'])
            else:
                snapshots[-1] = step['documentMetrics']

    hits = sum((journey['cacheDelta'] or {}).get('hits', 0) for journey in journeys)
    misses = sum((journey['cacheDelta'] or {}).get('misses', 0) for journey in journeys)
    return {
        'product_sha256': recording['productTreeSha256'],
        'journeys': len(journeys),
        'clicks': len(steps),
        'document_requests': sum(step['documents'] for step in steps),
        'startup_loading_states': sum(step['startupLoading'] for step in steps),
        'global_activity_indicators': sum(step['activityIndicator'] for step in steps),
        'sidebar_retained': sum(step['sameSidebar'] for step in steps),
        'header_retained': sum(step['sameHeader'] for step in steps),
        'route_p75_ms': percentile(step['ms'] for step in steps),
        'route_p95_ms': percentile((step['ms'] for step in steps), 0.95),
        'first_destination_p75_ms': percentile(journey['transitions'][0]['ms'] for journey in journeys),
        'revisit_p75_ms': percentile(step['ms'] for journey in journeys for step in journey['transitions'][1:]),
        'api_requests': sum(step['apiRequests'] for step in steps),
        'all_requests': sum(step['requests'] for step in steps) if all('requests' in step for step in steps) else None,
        'browser_task_ms': round(sum(j['browserTaskMs'] for j in journeys), 1) if all('browserTaskMs' in j for j in journeys) else None,
        'post_journey_heap_p75_mib': percentile(j['browserHeapBytes'] / 2**20 for j in journeys if 'browserHeapBytes' in j),
        'api_response_p75_ms': percentile(value for step in steps for value in step['apiMs']),
        'cold_html_ttfb_p75_ms': percentile(page['ttfbMs'] for page in cold),
        'cold_js_mean_bytes': statistics.mean(page['jsBytes'] for page in cold),
        'cold_script_requests_mean': statistics.mean(page['scripts'] for page in cold),
        'eligible_cache_hits': hits,
        'eligible_cache_misses': misses,
        'cache_hit_percent': round(100 * hits / (hits + misses), 2) if hits + misses else None,
        'sql_statements': sum(journey['sql'] for journey in journeys),
        'process_cpu_ms': round(sum(journey['serverCpuMs'] for journey in journeys), 1),
        'peak_rss_mib': round(max(journey['peakRssKiB'] for journey in journeys) / 1024, 1),
        'cold_lcp_p75_ms': percentile(page['lcp'] for page in cold),
        'document_cls_p75': percentile(page['cls'] for page in snapshots),
        'document_cls_max': round(max(page['cls'] for page in snapshots), 5),
        'long_tasks': sum(page['longTasks'] for page in snapshots),
        'note_event_p75_ms': percentile(journey['streamMs'] for journey in journeys if journey['streamMs'] is not None),
        'third_party_requests': sum(step['external'] for step in steps),
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('recording', type=Path, nargs='+')
    args = parser.parse_args()
    print(json.dumps({str(file): summarize(json.loads(file.read_text())) for file in args.recording}, indent=2))
