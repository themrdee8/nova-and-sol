import { supabaseClient } from "./supabaseClient";

export const addToCart = async (userId: string, productId: string) => {
  // NEW: refuse to add sold-out products (products.quantity is your stock)
  const { data: product } = await supabaseClient
    .from("products")
    .select("quantity")
    .eq("id", productId)
    .maybeSingle();

  if (product && product.quantity <= 0) {
    return { action: "soldout" };
  }

  const { data: existing, error } = await supabaseClient
    .from("cart_items")
    .select("id, quantity")
    .eq("user_id", userId)
    .eq("product_id", productId)
    .maybeSingle();

  if (error) {
    console.error("Error checking cart: ", error);
  }

  if (existing) {
    return { action: "notification" };
  } else {
    const { error: insertError } = await supabaseClient
      .from("cart_items")
      .insert({
        user_id: userId,
        product_id: productId,
        quantity: 1,
      });

    if (insertError) {
      console.error("Insert failed: ", insertError);
    }

    return { action: "added" };
  }
};

export const getCartItems = async (userId: string) => {
  const { data, error } = await supabaseClient
    .from("cart_items")
    // CHANGED: also selects products.quantity, aliased as `stock`
    .select(
      `id, quantity, products!inner (id, name, price, image_url, stock:quantity)`,
    )
    .eq("user_id", userId);

  if (error) throw error;
  // REMOVED: console.log(data) (it prints customer cart data in production)
  return data;
};

export const updateCartItemQuantity = async (
  cartItemId: string,
  newQuantity: number,
) => {
  if (newQuantity < 1) return;

  const { error } = await supabaseClient
    .from("cart_items")
    .update({ quantity: newQuantity })
    .eq("id", cartItemId);

  if (error) {
    console.error("Error updating quantity:", error);
  }
};

export const removeCartItem = async (cartItemId: string) => {
  const { error } = await supabaseClient
    .from("cart_items")
    .delete()
    .eq("id", cartItemId);

  if (error) {
    console.log("Error removing cart item:", error);
  }
};
