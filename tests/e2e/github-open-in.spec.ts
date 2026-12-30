import { expect, test } from '../support/fixtures'

const REPOSITORY_URL = 'https://github.com/farion1231/cc-switch'

for (const theme of [
  {
    name: 'light',
    background: 'rgb(255, 255, 255)',
    foreground: 'rgb(31, 35, 40)',
    muted: '#f6f8fa',
    border: '#d1d9e0',
    hover: 'rgb(239, 242, 245)',
  },
  {
    name: 'dark',
    background: 'rgb(13, 17, 23)',
    foreground: 'rgb(240, 246, 252)',
    muted: '#151b23',
    border: '#3d444d',
    hover: 'rgb(33, 40, 48)',
  },
]) {
  test(`GitHub Open in floats below its trigger in the ${theme.name} theme`, async ({
    context,
    extensionId,
  }) => {
    expect(extensionId).toBeTruthy()
    await context.route('https://github.com/**', async (route) => {
      await route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html>
        <html lang="en">
          <head>
            <meta name="octolytics-dimension-repository_nwo" content="farion1231/cc-switch">
            <style>
              :root {
                --fgColor-default: ${theme.foreground};
                --bgColor-default: ${theme.background};
                --bgColor-muted: ${theme.muted};
                --borderColor-default: ${theme.border};
                --control-bgColor-rest: ${theme.muted};
                --control-bgColor-hover: ${theme.hover};
              }
              body { margin: 0; color: var(--fgColor-default); font: 14px/20px sans-serif; }
              header { padding: 16px; background: var(--bgColor-muted); }
              .global-bar, [data-testid="top-nav-center"] { display: flex; align-items: center; gap: 16px; }
              [data-testid="top-nav-center"] { margin-left: auto; }
              button { height: 32px; }
              .btn { padding: 4px 12px; border: 1px solid var(--borderColor-default); border-radius: 6px; background: var(--control-bgColor-rest); cursor: pointer; }
              .d-inline-flex { display: inline-flex; }
              .d-flex { display: flex; }
              .flex-items-center { align-items: center; }
              .gap-1 { gap: 4px; }
              .gap-2 { gap: 8px; }
              a { color: #0969da; text-decoration: none; }
              main { padding: 32px; }
            </style>
          </head>
          <body>
            <header>
              <div class="global-bar">
                <nav aria-label="Breadcrumbs">farion1231 / cc-switch</nav>
                <div data-testid="top-nav-center">
                  <div data-component="ButtonGroup" class="searchButtonGroup">
                    <button type="button" aria-label="Open quick search dialog">Type / to search</button>
                  </div>
                </div>
              </div>
            </header>
            <main><h1>cc-switch</h1></main>
          </body>
        </html>`,
      })
    })

    const page = await context.newPage()
    await page.goto(REPOSITORY_URL)
    const trigger = page.getByLabel('Open reader links')
    const menu = page.getByRole('menu')
    await expect(trigger).toBeVisible()
    await expect(menu).toBeHidden()
    const headerHeight = await page
      .locator('header')
      .evaluate((header) => header.getBoundingClientRect().height)

    await trigger.click()
    await expect(menu).toBeVisible()
    expect(
      await page
        .locator('header')
        .evaluate((header) => header.getBoundingClientRect().height),
    ).toBe(headerHeight)
    await expect(menu).toHaveCSS('position', 'absolute')
    await expect(menu).toHaveCSS('background-color', theme.background)
    await expect(menu).toHaveCSS('border-top-width', '1px')
    await expect(menu).not.toHaveCSS('box-shadow', 'none')
    expect(
      await menu.evaluate((element) => {
        const menuBounds = element.getBoundingClientRect()
        const triggerBounds =
          element.previousElementSibling?.getBoundingClientRect()
        if (!triggerBounds) throw new Error('Reader menu trigger is missing')
        return {
          top: menuBounds.top - triggerBounds.bottom,
          right: menuBounds.right - triggerBounds.right,
        }
      }),
    ).toEqual({ top: 4, right: 0 })
    await expect(menu.getByRole('menuitem')).toHaveText([
      'Zread',
      'DeepWiki',
      'github.dev',
    ])
    const zreadLink = menu.getByRole('menuitem', { name: 'Zread', exact: true })
    await expect(zreadLink).toHaveAttribute(
      'href',
      'https://zread.ai/farion1231/cc-switch',
    )
    await expect(zreadLink).toHaveCSS('color', theme.foreground)
    await zreadLink.hover()
    await expect(zreadLink).toHaveCSS('background-color', theme.hover)
    await trigger.focus()
    await page.keyboard.press('Tab')
    await expect(zreadLink).toBeFocused()
    await page.getByRole('heading', { name: 'cc-switch' }).click()
    await expect(menu).toBeHidden()
    await page.close()
  })
}
