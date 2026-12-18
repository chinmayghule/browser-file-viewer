import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useViewerStore } from '../state/store';
import { SettingsPanel } from './SettingsPanel';

// jsdom does not implement the dialog methods; mirror the native behaviour.
const originalShowModal = HTMLDialogElement.prototype.showModal;
const originalClose = HTMLDialogElement.prototype.close;

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'open', {
    configurable: true,
    get(this: HTMLDialogElement) {
      return this.hasAttribute('open');
    },
  });
  HTMLDialogElement.prototype.showModal = function showModal(
    this: HTMLDialogElement,
  ) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

afterAll(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'open');
  HTMLDialogElement.prototype.showModal = originalShowModal;
  HTMLDialogElement.prototype.close = originalClose;
});

beforeEach(() => {
  localStorage.clear();
  useViewerStore.setState({ settings: DEFAULT_SETTINGS });
});

describe('SettingsPanel', () => {
  it('shows the current settings values', () => {
    useViewerStore.setState({
      settings: {
        ...DEFAULT_SETTINGS,
        theme: 'dark',
        appZoom: 1.5,
        fontSize: 18,
        fontFamily: "Georgia, 'Times New Roman', serif",
        wordWrap: false,
      },
    });

    render(<SettingsPanel open onClose={vi.fn()} />);

    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(screen.getByRole('slider', { name: /app zoom/i })).toHaveValue('150');
    expect(screen.getByRole('slider', { name: /font size/i })).toHaveValue('18');
    expect(screen.getByRole('combobox', { name: 'Font family' })).toHaveValue(
      "Georgia, 'Times New Roman', serif",
    );
    expect(screen.getByRole('checkbox', { name: 'Word wrap' })).not.toBeChecked();
  });

  it('updates the theme setting from the segmented control', async () => {
    const user = userEvent.setup();
    render(<SettingsPanel open onClose={vi.fn()} />);

    await user.click(screen.getByRole('radio', { name: 'Light' }));

    expect(useViewerStore.getState().settings.theme).toBe('light');
  });

  it('updates the app zoom setting from the range input', () => {
    render(<SettingsPanel open onClose={vi.fn()} />);

    fireEvent.change(screen.getByRole('slider', { name: /app zoom/i }), {
      target: { value: '150' },
    });

    expect(useViewerStore.getState().settings.appZoom).toBe(1.5);
  });

  it('calls onClose from the close button', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<SettingsPanel open onClose={onClose} />);

    await user.click(screen.getByRole('button', { name: 'Close settings' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
