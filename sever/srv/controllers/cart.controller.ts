import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/db';
import { sendResponse } from '../utils/response';
import { NailShape, NailLength } from '@prisma/client';

export const getCart = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = Number((req.session as typeof req.session & { userId?: number }).userId);
    if (!userId) return sendResponse(res, 401, false, 'Vui lòng đăng nhập.');

    const cart = await prisma.cart.findUnique({
      where: { userId },
      include: {
        items: {
          include: { product: { include: { images: true } } },
        },
      },
    });

    sendResponse(res, 200, true, 'Lấy thông tin giỏ hàng thành công', cart);
  } catch (error) {
    next(error);
  }
};

export const addToCart = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = Number((req.session as typeof req.session & { userId?: number }).userId);
    if (!userId) return sendResponse(res, 401, false, 'Vui lòng đăng nhập.');
    const { productId, quantity = 1, shape, length } = req.body;
    if (!Number.isInteger(Number(productId)) || Number(productId) <= 0 || !Object.values(NailShape).includes(shape) ||
      !Object.values(NailLength).includes(length) || !Number.isInteger(quantity) || quantity < 1)
      return sendResponse(res, 400, false, 'Sản phẩm, biến thể hoặc số lượng không hợp lệ.');

    let cart = await prisma.cart.findUnique({ where: { userId: Number(userId) } });

    if (!cart) {
      cart = await prisma.cart.create({ data: { userId: Number(userId) } });
    }

    const cartItem = await prisma.cartItem.upsert({
      where: {
        cartId_productId_shape_length: {
          cartId: cart.id,
          productId: Number(productId),
          shape,
          length,
        },
      },
      update: {
        quantity: { increment: quantity || 1 },
      },
      create: {
        cartId: cart.id,
        productId: Number(productId),
        shape,
        length,
        quantity: quantity || 1,
      },
    });

    sendResponse(res, 200, true, 'Thêm sản phẩm vào giỏ hàng thành công', cartItem);
  } catch (error) {
    next(error);
  }
};
type CartLine = {
  productId: number;
  shape: NailShape;
  length: NailLength;
  quantity: number;
};

function validLine(line: CartLine): boolean {
  return Boolean(
    line &&
    Number.isInteger(line.productId) &&
    line.productId > 0 &&
    Object.values(NailShape).includes(line.shape) &&
    Object.values(NailLength).includes(line.length) &&
    Number.isSafeInteger(line.quantity) &&
    line.quantity >= 0 &&
    line.quantity <= 2147483647
  );
}

export const saveCart = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const userId = Number(
    (req.session as typeof req.session & { userId?: number }).userId
  );

  if (!userId) {
    return sendResponse(res, 401, false, "Vui lòng đăng nhập.");
  }

  if (req.get("X-Cart-Owner") !== String(userId)) {
    return sendResponse(res, 409, false, "Tài khoản đã đổi. Hãy tải lại giỏ.");
  }

  const merge = req.method === "POST";
  const lines: CartLine[] = merge ? req.body?.items : [req.body];
  const before = req.body?.previousQuantity;

  if (
    !Array.isArray(lines) ||
    !lines.every(validLine) ||
    (!merge && (!Number.isInteger(before) || before < 0))
  ) {
    return sendResponse(res, 400, false, "Thông tin giỏ hàng không hợp lệ.");
  }

  try {
    const items = await prisma.$transaction(async (tx) => {
      const cart = await tx.cart.upsert({
        where: { userId },
        create: { userId },
        update: {},
      });

      for (const line of lines) {
        const key = {
          cartId: cart.id,
          productId: line.productId,
          shape: line.shape,
          length: line.length,
        };

        const existing = await tx.cartItem.findUnique({
          where: { cartId_productId_shape_length: key },
        });

        const oldQuantity = existing?.quantity ?? 0;

        const product = await tx.product.findUnique({
          where: { id: line.productId },
        });

        const validVariant =
          product?.status === "ACTIVE" &&
          product.shapeOptions.includes(line.shape) &&
          product.lengthOptions.includes(line.length);

        if (merge && (!validVariant || !product?.stock)) continue;

        const quantity = merge
          ? Math.max(oldQuantity, Math.min(line.quantity, product!.stock))
          : line.quantity;

        if (!merge && before !== oldQuantity) {
          throw new Error("CART_CHANGED");
        }

        if (
          quantity > oldQuantity &&
          (!validVariant || quantity > product!.stock)
        ) {
          throw new Error("CART_STOCK");
        }

        if (quantity === oldQuantity) continue;

        if (quantity === 0) {
          await tx.cartItem.deleteMany({ where: key });
        } else {
          await tx.cartItem.upsert({
            where: { cartId_productId_shape_length: key },
            create: { ...key, quantity },
            update: { quantity },
          });
        }
      }

      return tx.cartItem.findMany({
        where: { cartId: cart.id },
        orderBy: { id: "asc" },
      });
    }, { isolationLevel: "Serializable" });

    return sendResponse(res, 200, true, "Đã lưu giỏ hàng.", { userId, items });
  } catch (error) {
    if (error instanceof Error && error.message === "CART_STOCK") {
      return sendResponse(
        res, 409, false,
        "Biến thể đã ngừng bán hoặc số lượng vượt tồn kho."
      );
    }

    if (
      error instanceof Error &&
      (error.message === "CART_CHANGED" ||
        ["P2034", "P2002"].includes((error as { code?: string }).code ?? ""))
    ) {
      return sendResponse(
        res, 409, false,
        "Giỏ đã thay đổi. Vui lòng kiểm tra lại số lượng."
      );
    }

    return next(error);
  }
};
