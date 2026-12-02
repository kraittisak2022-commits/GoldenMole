import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SignInError } from '../auth/adminAuthService';
import LoginPage from './LoginPage';

const signIn = vi.fn();

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'anonymous',
    user: null,
    signIn,
    signOut: vi.fn(),
  }),
}));

function renderLogin() {
  return render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );
}

describe('LoginPage', () => {
  beforeEach(() => {
    signIn.mockReset();
  });

  it('renders only a clean sign-in form without exposing brand, sample data, or role details', () => {
    renderLogin();

    expect(screen.getByRole('heading', { name: 'เข้าสู่ระบบ' })).toBeInTheDocument();
    const username = screen.getByLabelText('ชื่อผู้ใช้');
    const password = screen.getByLabelText('รหัสผ่าน');
    expect(username).toHaveAttribute('autocomplete', 'username');
    expect(username).toHaveAttribute('autocapitalize', 'none');
    expect(username).toHaveAttribute('enterkeyhint', 'next');
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    expect(password).toHaveAttribute('enterkeyhint', 'go');
    expect(screen.getByRole('button', { name: 'เข้าสู่ระบบ' })).toBeInTheDocument();

    // Must NOT display sample figures, feature chips, brand, or SuperAdmin info
    expect(screen.queryByText(/GoldenMole/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/FlowAccount/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/SuperAdmin/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/รายรับเดือนนี้/)).not.toBeInTheDocument();
    expect(screen.queryByText(/แดชบอร์ด/)).not.toBeInTheDocument();
  });

  it('toggles password visibility from the keyboard-accessible button', async () => {
    const user = userEvent.setup();
    renderLogin();

    const password = screen.getByLabelText('รหัสผ่าน');
    expect(password).toHaveAttribute('type', 'password');

    const toggle = screen.getByRole('button', { name: 'แสดงรหัสผ่าน' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');

    await user.click(toggle);
    expect(password).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'ซ่อนรหัสผ่าน' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'ซ่อนรหัสผ่าน' }));
    expect(password).toHaveAttribute('type', 'password');
  });

  it('moves focus from username to password on Enter when password is empty, then submits', async () => {
    const user = userEvent.setup();
    signIn.mockResolvedValue(undefined);
    renderLogin();

    const username = screen.getByLabelText('ชื่อผู้ใช้');
    const password = screen.getByLabelText('รหัสผ่าน');

    await user.type(username, 'boss{Enter}');
    expect(password).toHaveFocus();
    expect(signIn).not.toHaveBeenCalled();

    await user.type(password, 'secret{Enter}');
    expect(signIn).toHaveBeenCalledWith('boss', 'secret');
  });

  it('shows an alert when signIn fails and clears it when typing again', async () => {
    const user = userEvent.setup();
    signIn.mockRejectedValue(
      new SignInError('bad_password', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'),
    );
    renderLogin();

    await user.type(screen.getByLabelText('ชื่อผู้ใช้'), 'boss');
    await user.type(screen.getByLabelText('รหัสผ่าน'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'เข้าสู่ระบบ' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
    });

    await user.type(screen.getByLabelText('รหัสผ่าน'), '1');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
