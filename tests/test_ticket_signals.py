import asyncio
import unittest

from labbily.ticket_signals import subscribe, wake


class Signals(unittest.IsolatedAsyncioTestCase):
    async def test_cross_thread_fanout_scoped_and_unsubscribed(self):
        with subscribe('a', 'one') as first, subscribe('a', 'one') as second, \
                subscribe('b', 'one') as other, subscribe('a', 'two') as different:
            await asyncio.to_thread(wake, 'a', 'one')
            await asyncio.wait_for(asyncio.gather(first.wait(), second.wait()), 1)
            self.assertFalse(other.is_set())
            self.assertFalse(different.is_set())
            first.clear()
        await asyncio.to_thread(wake, 'a', 'one')
        self.assertFalse(first.is_set())

    async def test_notifications_only_coalesce_until_consumed(self):
        with subscribe('a', 'one') as event:
            for _ in range(100):
                wake('a', 'one')
            await asyncio.wait_for(event.wait(), 1)
            event.clear()
            self.assertFalse(event.is_set())
            await asyncio.to_thread(wake, 'a', 'one')
            await asyncio.wait_for(event.wait(), 1)
