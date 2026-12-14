import type {Page} from '@playwright/test';

// Browser-only starting profiles; never import these into product code.
// Select explicitly with test.use({storageState: ...}) at file/describe scope.
// A fresh player begins at captain-controls; existing diagnostics expose
// the legacy explore-right/forward/use controls. Assert the expected entry
// point before attempting deployment, rather than retrying the wrong flow.
export const freshCaptainStorageState = () => ({cookies:[],origins:[]});

// Earlier views (classic first-person camera, schematic map, tactical lab)
// are opt-in for a captain. Reach them as a player does: menu -> Options.
export async function enablePrototypeViews(page:Page){
  await page.getByTestId('game-menu-open').click();
  await page.getByTestId('game-options').click();
  await page.getByTestId('game-prototypes').check();
  await page.keyboard.press('Escape');
  await page.getByTestId('game-resume').click();
}

// Relative to the frontend working directory, as in playwright.config.ts.
export const legacyDiagnosticsStorageState = './tests/tactical-existing.storageState.json';
