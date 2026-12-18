import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useViewerStore } from '../state/store';
import { SettingsPanel } from './SettingsPanel';

beforeEach(() => {
  localStorage.clear();
  useViewerStore.setState({ settings: DEFAULT_SETTINGS });
});

describe('SettingsPanel', () => {
  it('renders every setting in a dialog', () => {
    render(<SettingsPanel open onClose={vi.fn()} />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    for (const label of [
      'Theme',
      'App zoom',
      'Font size',
      'Font family',
      'Word wrap',
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('toggles word wrap from the checkbox', async () => {
    const user = userEvent.setup();
    render(<SettingsPanel open onClose={vi.fn()} />);

    await user.click(screen.getByRole('checkbox', { name: 'Word wrap' }));

    expect(useViewerStore.getState().settings.wordWrap).toBe(
      !DEFAULT_SETTINGS.wordWrap,
    );
  });

  it('calls onClose from the close button', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<SettingsPanel open onClose={onClose} />);

    await user.click(screen.getByRole('button', { name: 'Close' }));

    expect(onClose).toHaveBeenCalled();
  });
});
