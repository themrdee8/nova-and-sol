/* eslint-disable @typescript-eslint/no-explicit-any */
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

// Escapes customer-typed text so it can't inject HTML into emails
const esc = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const sendReceiptEmail = async ({
  to,
  order,
  items,
}: {
  to: string;
  order: any;
  items: any[];
}) => {
  const itemsHtml = items
    .map(
      (item) =>
        `<li>${esc(item.products.name)} x ${item.quantity} - GH¢ ${
          item.products.price * item.quantity
        }</li>`,
    )
    .join("");

  // Fixes the comma-operator bug that dropped delivery_location
  const deliveryText =
    [order.delivery_location, order.delivery_address]
      .filter(Boolean)
      .map(esc)
      .join(", ") || "To be confirmed";

  // resend.emails.send() returns { error } instead of throwing
  const { error } = await resend.emails.send({
    from: "Nova & Sol <orders@mail.novaandsol.com>",
    to,
    subject: "Your Nova & Sol order is confirmed ✨",
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111;">
        <p>Hey ${esc(order.first_name) || "there"},</p>

        <p>
          We got your order — thank you for shopping with
          <strong>Nova &amp; Sol 🤍</strong><br />
          Your pieces are now being prepared with care, and we’ll let you know
          as soon as they’re on the way.
        </p>

        <p><strong>Here’s a quick summary of your order:</strong></p>

        <ul style="padding-left: 18px;">
          <li><strong>Order Number:</strong> ${esc(order.reference)}</li>
          <li>
            <strong>Items:</strong>
            <ul style="margin-top: 6px;">
              ${itemsHtml}
            </ul>
          </li>
          <li><strong>Total paid:</strong> GH¢ ${order.total_amount}</li>
          <li><strong>Payment Method:</strong> Mobile Money</li>
          <li><strong>Delivery:</strong> ${deliveryText}</li>
        </ul>

        <!-- NEW: tells the customer the delivery fee is not included -->
        <p>
          <strong>Please note:</strong> the delivery fee is not included in the
          amount above. You’ll pay it directly to the delivery person when your
          order arrives.
        </p>

        <p>You’ll receive another email once your order has been shipped.</p>

        <p>
          In the meantime, feel free to keep up with us on Instagram →
          <a href="https://www.instagram.com/novaandsolatilier" target="_blank">
            @novaandsolatilier
          </a>
          for styling inspo, charm combos, and new drops 🌿
        </p>

        <p>
          With love,<br />
          <strong>The Nova &amp; Sol Team</strong>
        </p>
      </div>
    `,
  });

  // Surface failures so the webhook's try/catch logs them
  if (error) throw new Error(`Resend receipt failed: ${error.message}`);
};

export const sendAdminEmail = async ({
  order,
  items,
  userEmail,
}: {
  order: any;
  items: any[];
  userEmail: string;
}) => {
  const itemsHtml = items
    .map((item) => `<li>${esc(item.products.name)} x ${item.quantity}</li>`)
    .join("");

  const { error } = await resend.emails.send({
    from: "Nova & Sol <orders@mail.novaandsol.com>",
    to: process.env.ADMIN_EMAIL!,
    subject: "New Order Received",
    html: `
      <h2>New Order</h2>
      <p><strong>Customer:</strong> ${esc(userEmail)}</p>
      <p><strong>First Name:</strong> ${esc(order.first_name)}</p>
      <p><strong>Last Name:</strong> ${esc(order.last_name)}</p>
      <p><strong>Contact:</strong> ${esc(order.contact)}</p>
      <p><strong>Location:</strong> ${esc(order.delivery_location)}</p>
      <p><strong>Address:</strong> ${esc(order.delivery_address)}</p>

      <ul>${itemsHtml}</ul>

      <p><strong>Total paid online:</strong> GH¢ ${order.total_amount}</p>
      <!-- NEW: reminder for you -->
      <p><em>Delivery fee to be collected from the customer on arrival.</em></p>
    `,
  });

  if (error) throw new Error(`Resend admin email failed: ${error.message}`);
};
