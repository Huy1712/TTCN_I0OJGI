import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CartItemEntry } from "../../app/StudioContext";
import type { HomeProductPreview } from "../home/homeFixtures";
import { useAuth } from "../auth/AuthProvider";
import { apiClient } from "../../lib/apiClient";

type Row = {
    productId: number;
    shape: string;
    length: string;
    quantity: number;
};

type Snapshot = {
    userId: number;
    items: Row[];
};

const keyOf = (row: Row) =>
    JSON.stringify([String(row.productId), row.shape, row.length]);

export function usePersistentCart(
    products: HomeProductPreview[],
    showToast: (message: string) => void
) {
    const { user, status } = useAuth();
    const owner = user?.id ?? null;

    const activeOwner = useRef(owner);
    activeOwner.current = owner;

    const [guest, setGuest] = useState<Row[]>([]);
    const guestRef = useRef(guest);
    const mergeOwner = useRef<number | null>(null);
    const [saved, setSaved] = useState<Snapshot | null>(null);
    const [syncing, setSyncing] = useState(false);
    const writing = useRef(false);
    const version = useRef(0);

    const rows =
        owner === null ? guest : saved?.userId === owner ? saved.items : [];

    const busy =
        status === "loading" ||
        syncing ||
        (owner !== null && saved?.userId !== owner);

    const refresh = useCallback(async (signal?: AbortSignal) => {
        if (owner === null) return;

        const request = ++version.current;
        const draft = guestRef.current;

        if (draft.length && mergeOwner.current === null) {
            mergeOwner.current = owner;
        }

        const merge = draft.length > 0 && mergeOwner.current === owner;
        const options = {
            signal,
            headers: { "X-Cart-Owner": String(owner) },
        };

        const response = merge
            ? await apiClient.post<Snapshot>("/cart/merge", { items: draft }, options)
            : await apiClient.get<Snapshot | null>("/cart", options);

        if (
            signal?.aborted ||
            activeOwner.current !== owner ||
            request !== version.current
        ) return;

        if (response.data && response.data.userId !== owner) {
            throw new Error("Phiên tài khoản đã đổi. Hãy tải lại trang.");
        }

        if (merge) {
            guestRef.current = [];
            setGuest([]);
        }

        setSaved({ userId: owner, items: response.data?.items ?? [] });
    }, [owner]);

    useEffect(() => {
        setSaved(null);

        if (owner === null) {
            if (mergeOwner.current !== null) {
                guestRef.current = [];
                setGuest([]);
            }
            mergeOwner.current = null;
            return;
        }

        const controller = new AbortController();

        function load() {
            if (writing.current) return;

            void refresh(controller.signal).catch((error) => {
                if (!controller.signal.aborted) {
                    showToast(error instanceof Error ? error.message : "Không tải được giỏ.");
                }
            });
        }

        load();
        window.addEventListener("focus", load);

        return () => {
            controller.abort();
            window.removeEventListener("focus", load);
        };
    }, [owner, refresh, showToast]);

    const cart = useMemo(() => rows.flatMap((row) => {
        const product = products.find((p) => Number(p.id) === row.productId);

        if (
            !product ||
            !product.stock ||
            !product.shapeOptions.includes(row.shape) ||
            !product.lengthOptions.includes(row.length)
        ) return [];

        return [{
            product,
            quantity: Math.min(row.quantity, product.stock),
            selectedShape: row.shape,
            selectedLength: row.length,
        }];
    }), [rows, products]);

    async function change(row: Row, previousQuantity: number, message?: string) {
        if (busy || writing.current) {
            showToast("Đang đồng bộ giỏ, vui lòng thử lại.");
            return;
        }

        if (owner === null) {
            const next = guestRef.current.filter((item) => keyOf(item) !== keyOf(row));
            if (row.quantity) next.push(row);
            guestRef.current = next;
            setGuest(next);
            if (message) showToast(message);
            return;
        }

        writing.current = true;
        setSyncing(true);
        ++version.current;

        try {
            const { data } = await apiClient.patch<Snapshot>(
                "/cart/items",
                { ...row, previousQuantity },
                { headers: { "X-Cart-Owner": String(owner) } }
            );

            if (activeOwner.current !== owner || data.userId !== owner) return;

            setSaved(data);
            if (message) showToast(message);
        } catch (error) {
            if (activeOwner.current === owner) {
                showToast(error instanceof Error ? error.message : "Không lưu được giỏ.");

                try {
                    await refresh();
                } catch {
                    // Giữ giỏ đã được máy chủ xác nhận gần nhất.
                }
            }
        } finally {
            writing.current = false;
            setSyncing(false);

            if (activeOwner.current !== owner) {
                window.dispatchEvent(new Event("focus"));
            }
        }
    }

    function addToCart(
        product: HomeProductPreview,
        shape = product.shapeOptions[0],
        length = product.lengthOptions[0],
        quantity = 1
    ) {
        const row = { productId: Number(product.id), shape, length, quantity };
        const old = rows.find((item) => keyOf(item) === keyOf(row))?.quantity ?? 0;

        if (
            !Number.isInteger(quantity) ||
            quantity < 1 ||
            old + quantity > (product.stock ?? 0) ||
            !product.shapeOptions.includes(shape) ||
            !product.lengthOptions.includes(length)
        ) {
            showToast("Số lượng hoặc biến thể không hợp lệ.");
            return;
        }

        void change({ ...row, quantity: old + quantity }, old, "Đã thêm sản phẩm vào giỏ.");
    }

    function updateCartQuantity(key: string, delta: number) {
        const row = rows.find((item) => keyOf(item) === key);
        if (!row || !Number.isInteger(delta)) return;

        const stock = products.find((p) => Number(p.id) === row.productId)?.stock ?? 0;
        const quantity = Math.max(0, Math.min(stock, row.quantity) + delta);

        if (quantity > stock) {
            showToast("Số lượng vượt tồn kho.");
            return;
        }

        void change({ ...row, quantity }, row.quantity);
    }

    function removeFromCart(key: string) {
        const row = rows.find((item) => keyOf(item) === key);
        if (row) void change({ ...row, quantity: 0 }, row.quantity);
    }

    function clearCart() {
        if (owner !== null) {
            setSaved({ userId: owner, items: [] });
            void refresh().catch(() => showToast("Tải lại trang để xem giỏ mới nhất."));
        } else {
            guestRef.current = [];
            setGuest([]);
        }
    }

    return {
        cart: cart as CartItemEntry[],
        cartBusy: busy,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        clearCart,
    };
}