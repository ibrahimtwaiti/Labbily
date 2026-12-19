"""Outbound HTTPS to customer-configured endpoints, with SSRF protection.

The host must resolve only to public addresses; the connection goes to the address that
was checked (no second DNS lookup), with TLS verified for the original host name, and
redirects are never followed.
"""
import http.client
import ipaddress
import socket
import ssl
from urllib.parse import urlsplit


def public_host(url):
    p = urlsplit(url)
    if p.scheme != 'https' or not p.hostname or p.username or p.password or p.query or p.fragment or p.port not in (None, 443):
        raise ValueError('public_https_endpoint_required')
    addresses = [ipaddress.ip_address(x[4][0]) for x in socket.getaddrinfo(p.hostname, 443, type=socket.SOCK_STREAM)]
    if not addresses or any(not a.is_global or a.is_multicast or getattr(a, 'ipv4_mapped', None) for a in addresses):
        raise ValueError('public_https_endpoint_required')
    return p, str(addresses[0])


def post_json(url, body, headers, timeout=5):
    """POST to a checked public address; returns the HTTP status (3xx counts as failure upstream)."""
    target, address = public_host(url)
    with socket.create_connection((address, 443), timeout=timeout) as sock:
        with ssl.create_default_context().wrap_socket(sock, server_hostname=target.hostname) as secured:
            client = http.client.HTTPSConnection(target.hostname, timeout=timeout)
            client.sock = secured
            try:
                client.request('POST', target.path or '/', body, {'Content-Type': 'application/json', **headers})
                response = client.getresponse()
                response.read(4096)
                return response.status
            finally:
                client.close()
