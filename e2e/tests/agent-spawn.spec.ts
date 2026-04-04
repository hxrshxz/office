/**
 * E2E: Clicking "+ Agent" in the Pixel Agents webview uses the OpenCode presence path.
 *
 * Assertions:
 *   1. A VS Code terminal named "OpenCode #1" appears in the workbench.
 *   2. The old mock `claude` binary is not invoked.
 *   3. No Claude JSONL transcript is created in the isolated HOME.
 *
 * NOTE FOR NEW TESTS: As more specs are added, refactor session setup into a
 * Playwright fixture using test.extend<{ session: VSCodeSession }>() so that
 * launch/cleanup is automatic and tests stay focused on assertions. See:
 * https://playwright.dev/docs/test-fixtures
 */
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

import { launchVSCode, waitForWorkbench } from '../helpers/launch';
import { clickAddAgent, getPixelAgentsFrame, openPixelAgentsPanel } from '../helpers/webview';

test('clicking + Agent uses OpenCode presence instead of the Claude transcript path', async ({}, testInfo) => {
  const session = await launchVSCode(testInfo.title);
  const { window, tmpHome, mockLogFile } = session;
  const runVideo = window.video();

  test.setTimeout(120_000);

  try {
    // 1. Wait for VS Code workbench to be ready
    await waitForWorkbench(window);

    // 2. Open the Pixel Agents panel
    await openPixelAgentsPanel(window);

    // 3. Find the webview frame and click + Agent
    const frame = await getPixelAgentsFrame(window);
    await clickAddAgent(frame);

    // 4. Assert: terminal "OpenCode #1" is visible in VS Code UI.
    //    VS Code renders the terminal name as visible text in the tab bar.
    const terminalTab = window.getByText(/OpenCode #\d+/);
    await expect(terminalTab.first()).toBeVisible({ timeout: 15_000 });

    // 5. Assert: the old mock claude path was not used.
    const invocationLog = fs.existsSync(mockLogFile) ? fs.readFileSync(mockLogFile, 'utf8') : '';
    expect(invocationLog.trim()).toBe('');
    await testInfo.attach('mock-claude-invocations', {
      body: invocationLog || '[empty]',
      contentType: 'text/plain',
    });

    // 6. Assert: no Claude JSONL transcript was created.
    const projectsDir = path.join(tmpHome, '.claude', 'projects');

    const findJsonlFiles = (): string[] => {
      try {
        if (!fs.existsSync(projectsDir)) return [];
        return fs.readdirSync(projectsDir).flatMap((entry) => {
          const sub = path.join(projectsDir, entry);
          try {
            return fs.statSync(sub).isDirectory()
              ? fs.readdirSync(sub).filter((f) => f.endsWith('.jsonl'))
              : [];
          } catch {
            return [];
          }
        });
      } catch {
        return [];
      }
    };

    expect(findJsonlFiles()).toHaveLength(0);

    await testInfo.attach('jsonl-files', {
      body: findJsonlFiles().join('\n') || '[empty]',
      contentType: 'text/plain',
    });
  } finally {
    // Save a screenshot of the final state regardless of outcome
    const screenshotPath = path.join(
      __dirname,
      '../../test-results/e2e',
      `agent-spawn-final-${Date.now()}.png`,
    );
    try {
      fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
      await window.screenshot({ path: screenshotPath });
      await testInfo.attach('final-screenshot', {
        path: screenshotPath,
        contentType: 'image/png',
      });
    } catch {
      // screenshot failure is non-fatal
    }

    await session.cleanup();

    if (runVideo) {
      try {
        const videoPath = testInfo.outputPath('run-video.webm');
        await runVideo.saveAs(videoPath);
        await testInfo.attach('run-video', {
          path: videoPath,
          contentType: 'video/webm',
        });
      } catch {
        // video attachment failure is non-fatal
      }
    }
  }
});
