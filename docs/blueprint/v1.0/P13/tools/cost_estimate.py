#!/usr/bin/env python3
"""Offline estimate only; no API calls or purchases."""
import argparse
from decimal import Decimal as D

def estimate(accounts, outbound, rented=0, rental_usd=D('3')):
    if min(accounts, outbound, rented, rental_usd) < 0 or rented > accounts:
        raise ValueError('nonnegative values and rented <= accounts required')
    a = D(max(0,min(accounts,10)-2)*6 + max(0,min(accounts,100)-10)*3 + max(0,accounts-100))
    m = D(max(0,outbound-10000))*D('0.0001')
    n = D(rented)*rental_usd
    return a,m,n,a+m+n

if __name__ == '__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--accounts',type=int,required=True)
    p.add_argument('--outbound',type=int,required=True,help='total monthly outgoing messages')
    p.add_argument('--rented',type=int,default=0)
    p.add_argument('--rental-usd',type=D,default=D('3'))
    p.add_argument('--x-dm-reads',type=int,default=0,help='billable X DM read resources only')
    p.add_argument('--x-dm-sends',type=int,default=0,help='billable X DM send resources only')
    v=p.parse_args()
    if min(v.x_dm_reads,v.x_dm_sends)<0 or not v.rental_usd.is_finite():
        p.error('use nonnegative counts and finite prices')
    try:
        a,m,n,total=estimate(v.accounts,v.outbound,v.rented,v.rental_usd)
    except ValueError as exc:
        p.error(str(exc))
    x=D('0.010')*v.x_dm_reads+D('0.015')*v.x_dm_sends
    total+=x
    print(f'accounts=${a:.2f} messages=${m:.4f} numbers=${n:.2f} X_DM=${x:.3f} subtotal=${total:.4f} SAR~{total*D("3.75"):.2f}')
    print('Planning scenario only. Excludes other X operations, Meta, taxes, infrastructure and prorating.')
