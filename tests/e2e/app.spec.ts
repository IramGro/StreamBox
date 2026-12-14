// E2E Tests for STREAMBOX

import { test, expect } from '@playwright/test';

test.describe('STREAMBOX App', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('should load without errors', async ({ page }) => {
    await expect(page).toHaveTitle('STREAMBOX');
  });

  test('should show empty state when no providers', async ({ page }) => {
    // Wait for app to load
    await page.waitForSelector('text=No hay proveedores configurados', { timeout: 10000 });
    
    // Check empty state is visible
    await expect(page.locator('text=No hay proveedores configurados')).toBeVisible();
    await expect(page.locator('text=Agregar proveedor')).toBeVisible();
  });

  test('should navigate to providers page', async ({ page }) => {
    await page.click('text=Agregar proveedor');
    await expect(page).toHaveURL(/\/providers/);
    await expect(page.locator('text=Proveedores de contenido')).toBeVisible();
  });

  test('should show provider form tabs', async ({ page }) => {
    await page.goto('/providers');
    
    // Check tabs are visible
    await expect(page.locator('role=tab[name="M3U"]')).toBeVisible();
    await expect(page.locator('role=tab[name="M3U8"]')).toBeVisible();
    await expect(page.locator('role=tab[name="XTREAM"]')).toBeVisible();
    await expect(page.locator('role=tab[name="URL"]')).toBeVisible();
  });

  test('should validate M3U form', async ({ page }) => {
    await page.goto('/providers');
    
    // Try to submit empty form
    await page.click('button:has-text("Guardar")');
    
    // Should show validation error
    await expect(page.locator('text=El nombre es obligatorio')).toBeVisible();
  });

  test('should toggle theme', async ({ page }) => {
    // Find theme toggle button
    const themeButton = page.locator('button[aria-label*="tema"], button[aria-label*="theme"]').first();
    
    if (await themeButton.isVisible()) {
      await themeButton.click();
      // Check theme changed
      const html = page.locator('html');
      await expect(html).toHaveAttribute('data-theme', 'light');
    }
  });

  test('should be responsive', async ({ page }) => {
    // Test mobile viewport
    await page.setViewportSize({ width: 375, height: 667 });
    await page.reload();
    
    // Should show bottom nav on mobile
    await expect(page.locator('nav[role="navigation"] >> text=Inicio')).toBeVisible();
    
    // Test desktop viewport
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.reload();
    
    // Should show sidebar on desktop
    await expect(page.locator('aside:has-text("STREAMBOX")')).toBeVisible();
  });
});

test.describe('PWA Features', () => {
  test('should have manifest', async ({ page }) => {
    const manifestLink = page.locator('link[rel="manifest"]');
    await expect(manifestLink).toHaveAttribute('href', '/manifest.json');
  });

  test('should register service worker', async ({ page }) => {
    await page.goto('/');
    
    // Check if SW is registered
    const swRegistered = await page.evaluate(() => {
      return navigator.serviceWorker.ready.then(reg => !!reg);
    });
    
    expect(swRegistered).toBe(true);
  });
});

test.describe('Accessibility', () => {
  test('should have proper heading structure', async ({ page }) => {
    await page.goto('/');
    
    const h1 = page.locator('h1');
    await expect(h1).toHaveCount(1);
  });

  test('should have skip link', async ({ page }) => {
    await page.goto('/');
    
    // Tab to reveal skip link
    await page.keyboard.press('Tab');
    
    const skipLink = page.locator('.skip-link:focus');
    await expect(skipLink).toBeVisible();
  });

  test('should support keyboard navigation', async ({ page }) => {
    await page.goto('/providers');
    
    // Tab through tabs
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    
    const activeTab = page.locator('role=tab[aria-selected="true"]');
    await expect(activeTab).toBeVisible();
  });
});