import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { PreferencesStep } from '../../src/features/profile/ui/onboarding/PreferencesStep';

// Every mocked host view shares these native-method mocks (react-native/jest/setup.js).
const nativeMethods = jest.requireActual<{ measureInWindow: jest.Mock }>(
  'react-native/jest/MockNativeMethods',
);

const FR = { id: '10000000-0000-4000-8000-000000000002', name: 'Francesa', continents: ['europe'] };
const JP = { id: '10000000-0000-4000-8000-000000000005', name: 'Japonesa', continents: ['asia'] };
const FR_ROW = 'Francesa, França, Europa';
const JP_ROW = 'Japonesa, Japão, Ásia';

function Harness({ onToggle }: { readonly onToggle: (id: string) => void }) {
  const [chosen, setChosen] = useState<readonly string[]>([]);
  return (
    <PreferencesStep
      cuisines={[FR, JP]}
      chosen={chosen}
      busy={false}
      error={null}
      onToggle={(id) => {
        onToggle(id);
        setChosen((list) => (list.includes(id) ? list.filter((c) => c !== id) : [...list, id]));
      }}
      onConfirm={() => undefined}
      onSkip={() => undefined}
      onBack={() => undefined}
    />
  );
}

async function renderStep(reduceMotion: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduceMotion);
  const onToggle = jest.fn();
  render(<Harness onToggle={onToggle} />);
  // Let the reduce-motion setting resolve before the first tap.
  await act(async () => undefined);
  return onToggle;
}

/** Flush the three window measurements of a launch. */
const measured = () => act(async () => undefined);

describe('Flag flight to the mini pot (UX-02, ACESSIBILIDADE "voo")', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    nativeMethods.measureInWindow.mockImplementation((done: (...box: number[]) => void) =>
      done(0, 0, 40, 28),
    );
  });

  afterEach(() => {
    nativeMethods.measureInWindow.mockReset();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('a marked flag flies and lands within the 500 ms feedback band', async () => {
    await renderStep(false);

    fireEvent.press(screen.getByRole('checkbox', { name: FR_ROW }));
    await measured();
    expect(screen.getByTestId(`flying-flag-${FR.id}`)).toBeTruthy();

    act(() => jest.advanceTimersByTime(500));
    expect(screen.queryByTestId(`flying-flag-${FR.id}`)).toBeNull();
  });

  it('never blocks the next tap: another row toggles mid-flight', async () => {
    const onToggle = await renderStep(false);

    fireEvent.press(screen.getByRole('checkbox', { name: FR_ROW }));
    await measured();
    fireEvent.press(screen.getByRole('checkbox', { name: JP_ROW }));

    expect(onToggle).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('checkbox', { name: JP_ROW })).toBeChecked();
  });

  it('unmarking mid-flight cancels that flag only', async () => {
    await renderStep(false);

    fireEvent.press(screen.getByRole('checkbox', { name: FR_ROW }));
    fireEvent.press(screen.getByRole('checkbox', { name: JP_ROW }));
    await measured();
    fireEvent.press(screen.getByRole('checkbox', { name: FR_ROW }));

    expect(screen.queryByTestId(`flying-flag-${FR.id}`)).toBeNull();
    expect(screen.getByTestId(`flying-flag-${JP.id}`)).toBeTruthy();
  });

  it('does not exist with reduced motion', async () => {
    await renderStep(true);

    fireEvent.press(screen.getByRole('checkbox', { name: FR_ROW }));
    await measured();

    expect(screen.queryByTestId(`flying-flag-${FR.id}`)).toBeNull();
    expect(screen.getByRole('checkbox', { name: FR_ROW })).toBeChecked();
  });
});
