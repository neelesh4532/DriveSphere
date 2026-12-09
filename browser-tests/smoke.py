"""Browser workflows against fresh, synthetic in-memory servers (no real accounts)."""
import os
import socket
import subprocess
import time
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path
from urllib.request import urlopen
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]

@contextmanager
def app(showcase=False):
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        port = s.getsockname()[1]
    env = dict(os.environ, PORT=str(port), DATABASE_PATH=':memory:', DEMO_MODE='1', SHOWCASE_MODE='0', COOKIE_SECURE='0')
    command = ['node', 'src/showcase.js' if showcase else 'src/server.js']
    proc = subprocess.Popen(command, cwd=ROOT, env=env)
    url = f'http://127.0.0.1:{port}'
    try:
        for _ in range(100):
            if proc.poll() is not None:
                raise RuntimeError('DriveSphere exited before becoming ready')
            try:
                with urlopen(url + '/api/health', timeout=1) as r:
                    if r.status == 200:
                        break
            except OSError:
                time.sleep(.1)
        else:
            raise RuntimeError('DriveSphere did not become ready')
        yield url
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()


def sign_in(page, role):
    page.get_by_role('button', name='Sign in', exact=True).click()
    page.get_by_role('button', name=role, exact=True).click()
    expect(page.get_by_role('button', name='Sign out', exact=True)).to_be_visible()


def sign_out(page):
    page.get_by_role('button', name='Sign out', exact=True).click()
    expect(page.get_by_role('button', name='Sign in', exact=True)).to_be_visible()


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        with app() as url:
            page = browser.new_page(viewport={'width': 1440, 'height': 900})
            errors = []
            page.on('pageerror', lambda err: errors.append(str(err)))
            page.goto(url)
            expect(page.locator('#vehicles .card')).to_have_count(6)
            sign_in(page, 'Customer')
            day = datetime.now(ZoneInfo('Asia/Kolkata')).date()
            page.locator('#search input[name=start]').fill(day.isoformat())
            page.locator('#search input[name=end]').fill((day + timedelta(days=1)).isoformat())
            page.locator('#search select[name=city]').select_option('Noida')
            page.get_by_role('button', name='Find cars').click()
            expect(page.locator('#vehicles .card')).to_have_count(2)
            car = page.locator('#vehicles .card').filter(has_text='Maruti Swift')
            car.get_by_role('button', name='Reserve vehicle').click()
            expect(page.locator('#booking-list .card')).to_have_count(1)
            page.get_by_role('button', name='Simulate payment', exact=False).click()
            expect(page.locator('#booking-list')).to_contain_text('Payment: paid')
            with page.expect_download() as dl:
                page.get_by_role('button', name='Download reservation statement').click()
            assert dl.value.suggested_filename.endswith('.txt')
            sign_out(page)
            sign_in(page, 'Owner')
            page.get_by_role('button', name='Reservations', exact=True).click()
            page.get_by_role('button', name='Check out vehicle').click()
            page.locator('#action-form input[name=mileage_km]').fill('10')
            page.get_by_role('button', name='Save record').click()
            page.get_by_role('button', name='Check in vehicle').click()
            page.locator('#action-form input[name=mileage_km]').fill('100')
            page.get_by_role('button', name='Save record').click()
            expect(page.locator('#booking-list')).to_contain_text('RETURNED')
            page.get_by_role('button', name='Fleet', exact=True).click()
            expect(page.locator('#metrics')).to_contain_text('Owner credits')
            sign_out(page)
            sign_in(page, 'Admin')
            expect(page.locator('#admin-metrics')).to_contain_text('Registered accounts')
            expect(page.locator('#audit-list')).to_contain_text('rental.returned')
            assert not errors, errors
            page.close()
        with app(showcase=True) as url:
            page = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
            errors = []
            page.on('pageerror', lambda err: errors.append(str(err)))
            page.goto(url)
            expect(page.locator('#showcase-info')).to_be_visible()
            expect(page.locator('#auth-button')).to_be_hidden()
            expect(page.locator('#vehicles .card')).to_have_count(6)
            expect(page.get_by_role('button', name='Preview only').first).to_be_disabled()
            page.locator('#sort-vehicles').select_option('price')
            page.locator('[data-compare]').nth(0).click()
            page.locator('[data-compare]').nth(1).click()
            page.locator('#compare-open').click()
            expect(page.locator('#compare-dialog')).to_be_visible()
            expect(page.locator('#compare-content thead th')).to_have_count(3)
            expect(page.locator('#compare-content')).to_contain_text('Refundable deposit')
            page.get_by_role('button', name='Close comparison').click()
            expect(page.locator('#compare-dialog')).to_be_hidden()
            page.locator('summary').filter(has_text='Smart match').click()
            page.get_by_role('button', name='Smart match', exact=True).click()
            expect(page.locator('#vehicle-count')).to_contain_text('ranked by preference')
            page.locator('summary').filter(has_text='Intelligence lab').click()
            page.get_by_role('button', name='Forecast seven days').click()
            expect(page.locator('#forecast-result progress')).to_have_count(7)
            page.get_by_role('button', name='Estimate service date').click()
            expect(page.locator('#service-result')).to_contain_text('55 days')
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'Horizontal overflow on mobile'
            assert not errors, errors
            page.close()
        browser.close()
    print('Browser smoke workflows passed: customer -> owner -> admin, mobile showcase.')

if __name__ == '__main__':
    main()
