"use client";

import { useState } from "react";
import Link from "next/link";
import { addCartItem, readCart } from "@/lib/cart";

type AddToCartButtonProps = {
  storeSlug: string;
  product: {
    id: string;
    name: string;
    slug: string;
    price: string;
    stock: number;
  };
};

export function AddToCartButton({ storeSlug, product }: AddToCartButtonProps) {
  const [added, setAdded] = useState(false);

  function addToCart() {
    const storageKey = `commerce-cart:${storeSlug}`;
    const cart = readCart(window.localStorage.getItem(storageKey));
    window.localStorage.setItem(
      storageKey,
      JSON.stringify(
        addCartItem(cart, {
          productId: product.id,
          name: product.name,
          slug: product.slug,
          price: product.price,
        }),
      ),
    );
    setAdded(true);
  }

  if (product.stock < 1) return null;

  return (
    <div className="cart-actions">
      <button className="button button--primary" onClick={addToCart} type="button">
        Agregar al carrito
      </button>
      {added && (
        <p className="form-message" role="status">
          Agregado. <Link href={`/s/${encodeURIComponent(storeSlug)}/checkout`}>Ir al carrito</Link>
        </p>
      )}
    </div>
  );
}
