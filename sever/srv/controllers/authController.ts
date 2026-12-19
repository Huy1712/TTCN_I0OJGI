import { Request, Response } from 'express';
import { prisma } from '../config/db';
import * as argon2 from 'argon2';
import { randomInt } from 'node:crypto';
import { isEmailTransportConfigured, sendPasswordResetEmail } from '../email';

const PASSWORD_RESET_CODE_TTL_MS = 10 * 60 * 1000;
const PASSWORD_RESET_REQUEST_INTERVAL_MS = 60 * 1000;
const PASSWORD_RESET_MAX_ATTEMPTS = 5;

const passwordResetRequestAccepted = (res: Response): void => {
  res.status(200).json({
    success: true,
    message: 'Nếu email thuộc một tài khoản, mã xác minh sẽ được gửi đến hộp thư đó.',
    data: null,
    error: null,
  });
};


// 1. Đăng ký tài khoản
export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password, fullName, phone } = req.body;

    if (!email || !password || !fullName) {
      res.status(400).json({
        success: false,
        message: 'Vui lòng cung cấp đầy đủ thông tin.',
        data: null,
        error: 'MISSING_FIELDS',
      });
      return;
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      res.status(400).json({
        success: false,
        message: 'Email này đã được sử dụng.',
        data: null,
        error: 'EMAIL_ALREADY_EXISTS',
      });
      return;
    }

    const passwordHash = await argon2.hash(password);

    const newUser = await prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName,
        phone: phone ? String(phone).trim() : null,
        role: 'CUSTOMER',
      },
    });

    if (req.session) {
      (req.session as any).userId = newUser.id;
    }

    res.status(201).json({
      success: true,
      message: 'Đăng ký thành công!',
      data: {
        user: {
          id: newUser.id,
          email: newUser.email,
          fullName: newUser.fullName ?? '',
          phone: newUser.phone ?? null,
          role: newUser.role,
          createdAt: newUser.createdAt.toISOString(),
          updatedAt: newUser.updatedAt.toISOString(),
        },
        csrfToken: 'mock-csrf-token',
      },
      error: null,
    });
  } catch (error: any) {
    console.error('REGISTER_ERROR:', error);
    res.status(500).json({
      success: false,
      message: 'Lỗi server nội bộ.',
      data: null,
      error: error.message || 'INTERNAL_SERVER_ERROR',
    });
  }
};

// 2. Đăng nhập
export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body;
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user?.isActive || !(await argon2.verify(user.passwordHash, password))) {
      res.status(401).json({
        success: false,
        message: 'Email hoặc mật khẩu không chính xác.',
        data: null,
        error: 'INVALID_CREDENTIALS',
      });
      return;
    }

    if (req.session) {
      (req.session as any).userId = user.id;
    }

    res.status(200).json({
      success: true,
      message: 'Đăng nhập thành công!',
      data: {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName ?? '',
          phone: user.phone ?? null,
          role: user.role,
          createdAt: user.createdAt.toISOString(),
          updatedAt: user.updatedAt.toISOString(),
        },
        csrfToken: 'mock-csrf-token',
      },
      error: null,
    });
  } catch (error: any) {
    console.error('LOGIN_ERROR:', error);
    res.status(500).json({ success: false, message: 'Lỗi server', data: null, error: error.message });
  }
};

// 3. Lấy thông tin user hiện tại
export const getCurrentUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = (req.session as any)?.userId;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized', data: null, error: 'UNAUTHORIZED' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: Number(userId) } });
    if (!user?.isActive) {
      res.status(404).json({ success: false, message: 'User not found', data: null, error: 'USER_NOT_FOUND' });
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Success',
      data: {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName ?? '',
          phone: user.phone ?? null,
          role: user.role,
          createdAt: user.createdAt.toISOString(),
          updatedAt: user.updatedAt.toISOString(),
        },
        csrfToken: 'mock-csrf-token',
      },
      error: null,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Lỗi server', data: null, error: error.message });
  }
};

// 4. Lấy CSRF Token
export const getCsrfToken = async (req: Request, res: Response): Promise<void> => {
  res.status(200).json({ success: true, message: 'OK', data: { csrfToken: 'mock-csrf-token' }, error: null });
};

// 5. Đăng xuất
export const logout = async (req: Request, res: Response): Promise<void> => {
  if (req.session) req.session.destroy(() => {});
  res.clearCookie('connect.sid');
  res.status(200).json({ success: true, message: 'Logout success', data: { message: 'OK' }, error: null });
};

export const requestPasswordReset = async (req: Request, res: Response): Promise<void> => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({
      success: false,
      message: 'Vui lòng nhập địa chỉ email hợp lệ.',
      data: null,
      error: 'INVALID_EMAIL',
    });
    return;
  }

  if (!isEmailTransportConfigured()) {
    console.error('PASSWORD_RESET_EMAIL_ERROR: SMTP_HOST and SMTP_FROM must be configured.');
    res.status(503).json({
      success: false,
      message: 'Hệ thống chưa cấu hình dịch vụ gửi email. Vui lòng liên hệ quản trị viên.',
      data: null,
      error: 'EMAIL_SERVICE_UNAVAILABLE',
    });
    return;
  }

  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user?.isActive) {
      passwordResetRequestAccepted(res);
      return;
    }

    const latestToken = await prisma.passwordResetToken.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    if (latestToken && Date.now() - latestToken.createdAt.getTime() < PASSWORD_RESET_REQUEST_INTERVAL_MS) {
      passwordResetRequestAccepted(res);
      return;
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const codeHash = await argon2.hash(code);
    await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: codeHash,
        expiresAt: new Date(Date.now() + PASSWORD_RESET_CODE_TTL_MS),
      },
    });

    try {
      await sendPasswordResetEmail(user.email, code);
    } catch (error) {
      console.error('PASSWORD_RESET_EMAIL_ERROR:', error);
      try {
        await prisma.passwordResetToken.deleteMany({ where: { tokenHash: codeHash } });
      } catch (cleanupError) {
        console.error('PASSWORD_RESET_TOKEN_CLEANUP_ERROR:', cleanupError);
      }
    }

    passwordResetRequestAccepted(res);
  } catch (error) {
    console.error('PASSWORD_RESET_REQUEST_ERROR:', error);
    res.status(500).json({
      success: false,
      message: 'Không thể xử lý yêu cầu lúc này. Vui lòng thử lại sau.',
      data: null,
      error: 'INTERNAL_SERVER_ERROR',
    });
  }
};

export const resetPassword = async (req: Request, res: Response): Promise<void> => {
  const { email: rawEmail, code, password } = req.body ?? {};
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof code !== 'string' ||
    !/^\d{6}$/.test(code) ||
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 128 ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/[0-9]/.test(password)
  ) {
    res.status(400).json({
      success: false,
      message: 'Mã xác minh không hợp lệ hoặc mật khẩu chưa đáp ứng yêu cầu.',
      data: null,
      error: 'INVALID_RESET_REQUEST',
    });
    return;
  }

  try {
    const user = await prisma.user.findUnique({ where: { email } });
    const invalidCodeResponse = (): void => {
      res.status(400).json({
        success: false,
        message: 'Mã xác minh không hợp lệ, đã hết hạn hoặc đã hết số lần thử.',
        data: null,
        error: 'INVALID_OR_EXPIRED_RESET_CODE',
      });
    };

    if (!user?.isActive) {
      invalidCodeResponse();
      return;
    }

    const resetCode = await prisma.passwordResetToken.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    const now = new Date();
    if (
      !resetCode ||
      resetCode.expiresAt <= now ||
      resetCode.attempts >= PASSWORD_RESET_MAX_ATTEMPTS
    ) {
      invalidCodeResponse();
      return;
    }

    let codeMatches = false;
    try {
      codeMatches = await argon2.verify(resetCode.tokenHash, code);
    } catch (error) {
      console.error('PASSWORD_RESET_CODE_VERIFY_ERROR:', error);
    }
    if (!codeMatches) {
      await prisma.passwordResetToken.updateMany({
        where: {
          id: resetCode.id,
          attempts: { lt: PASSWORD_RESET_MAX_ATTEMPTS },
          expiresAt: { gt: now },
        },
        data: { attempts: { increment: 1 } },
      });
      invalidCodeResponse();
      return;
    }

    const passwordHash = await argon2.hash(password);

    const didReset = await prisma.$transaction(async (transaction) => {
      const consumed = await transaction.passwordResetToken.deleteMany({
        where: {
          id: resetCode.id,
          attempts: { lt: PASSWORD_RESET_MAX_ATTEMPTS },
          expiresAt: { gt: now },
        },
      });
      if (!consumed.count) return false;

      const updatedUser = await transaction.user.updateMany({
        where: { id: user.id, isActive: true },
        data: { passwordHash },
      });
      if (!updatedUser.count) return false;
      await transaction.passwordResetToken.deleteMany({ where: { userId: user.id } });
      return true;
    });

    if (!didReset) {
      invalidCodeResponse();
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Đặt lại mật khẩu thành công.',
      data: null,
      error: null,
    });
  } catch (error) {
    console.error('PASSWORD_RESET_ERROR:', error);
    res.status(500).json({
      success: false,
      message: 'Không thể đặt lại mật khẩu lúc này. Vui lòng thử lại sau.',
      data: null,
      error: 'INTERNAL_SERVER_ERROR',
    });
  }
};
