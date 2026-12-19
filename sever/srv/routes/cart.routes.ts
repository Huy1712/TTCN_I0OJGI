import { Router } from "express";
import {
    getCart,
    addToCart,
    saveCart,
} from "../controllers/cart.controller";

const router = Router();

router.get("/", getCart);
router.patch("/items", saveCart);
router.post("/merge", saveCart);

router.get("/:userId", getCart);
router.post("/items", addToCart);

export default router;