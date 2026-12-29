import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FileText, RotateCcw, ShieldCheck, Truck } from "lucide-react";

const POLICIES: Record<string, { title: string; updated: string; icon: typeof Truck; sections: { heading: string; body: string[] }[] }> = {
  shipping: {
    title: "Shipping policy",
    updated: "1 December 2026",
    icon: Truck,
    sections: [
      {
        heading: "Delivery options",
        body: [
          "Regular courier: delivered within 2 to 4 business days at Rp 18.000.",
          "Express courier: priority handling, delivered within 1 to 2 business days at Rp 32.000.",
          "Same day (Jabodetabek): order before 14:00 WIB for delivery the same day in Greater Jakarta at Rp 45.000.",
        ],
      },
      {
        heading: "Processing and tracking",
        body: [
          "Orders move to processing once payment is confirmed. We pack orders on business days and add a tracking number as soon as the parcel is handed to the courier.",
          "You can follow every step from the order page in your account. Tracking updates are recorded as the parcel moves.",
        ],
      },
      {
        heading: "Payment window",
        body: [
          "Stock is reserved for you while an order is awaiting payment. If payment is not completed before the deadline shown on the order, the order is cancelled automatically and the reserved stock is released.",
        ],
      },
    ],
  },
  returns: {
    title: "Returns and refunds",
    updated: "1 December 2026",
    icon: RotateCcw,
    sections: [
      {
        heading: "14-day return window",
        body: [
          "You can request a return within 14 days of delivery from the order page in your account. Describe the issue and our customer service team will review the request.",
          "Products should be returned in their original packaging with all included accessories and proof of purchase.",
        ],
      },
      {
        heading: "Review and refunds",
        body: [
          "Once a return is approved, the refund is sent to the original payment method. Depending on your bank or wallet, funds arrive within 1 to 14 business days.",
          "If an order is cancelled before payment, no money is captured and reserved stock is released immediately. If a payment settles after an order was cancelled, our team contacts you to arrange a refund or re-fulfilment.",
        ],
      },
    ],
  },
  warranty: {
    title: "Warranty",
    updated: "1 December 2026",
    icon: ShieldCheck,
    sections: [
      {
        heading: "Manufacturer warranty",
        body: [
          "Every product is covered by the manufacturer warranty shown on its product page. Warranty length varies by product and is listed under the specifications.",
          "Warranty covers manufacturing defects under normal use. Physical damage, liquid damage and unauthorised repairs are not covered.",
        ],
      },
      {
        heading: "Making a claim",
        body: [
          "Contact support with your order number and a description of the issue. We will guide you through the service centre or repair process for the brand.",
        ],
      },
    ],
  },
  privacy: {
    title: "Privacy policy",
    updated: "1 December 2026",
    icon: FileText,
    sections: [
      {
        heading: "What we collect",
        body: [
          "Account details you provide (name, email, phone number and delivery addresses), order history, and the reviews and wishlist items you create.",
          "Payment details are processed by our payment provider. Voltora does not store full card numbers or bank credentials.",
        ],
      },
      {
        heading: "How we use it",
        body: [
          "To process orders, arrange delivery, provide support, prevent fraud and send transactional messages about your orders.",
          "Marketing emails are only sent when you subscribe to the newsletter, and you can unsubscribe at any time.",
        ],
      },
      {
        heading: "Security",
        body: [
          "Passwords are stored as Argon2id hashes. Staff accounts require two-factor authentication. Access to customer and order data is limited by role-based permissions and actions are recorded in an audit trail.",
        ],
      },
    ],
  },
  terms: {
    title: "Terms of service",
    updated: "1 December 2026",
    icon: FileText,
    sections: [
      {
        heading: "Using Voltora",
        body: [
          "By creating an account or placing an order you agree to provide accurate information and to use the store lawfully. You are responsible for keeping your account credentials secure.",
        ],
      },
      {
        heading: "Orders and pricing",
        body: [
          "All prices are shown in Indonesian rupiah (IDR) and include applicable taxes unless stated otherwise at checkout. An order is only confirmed once payment is received.",
          "We may cancel and refund an order if stock is unavailable, a pricing error occurred, or fraud is suspected.",
        ],
      },
      {
        heading: "Reviews",
        body: [
          "Reviews can be submitted by customers after an order is delivered, one review per purchased item. Reviews are moderated before publishing and must be honest and respectful.",
        ],
      },
    ],
  },
};

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  return { title: POLICIES[slug]?.title ?? "Policy" };
}

export default async function PolicyPage({ params }: { params: Params }) {
  const { slug } = await params;
  const policy = POLICIES[slug];
  if (!policy) notFound();
  const Icon = policy.icon;
  return (
    <div className="container-page max-w-3xl py-10">
      <p className="text-sm font-medium text-brand-600">Policies</p>
      <h1 className="mt-1 flex items-center gap-2 text-3xl font-extrabold">
        <Icon className="size-7 text-brand-500" aria-hidden /> {policy.title}
      </h1>
      <p className="mt-2 text-sm text-muted">Last updated {policy.updated}</p>
      <div className="mt-8 space-y-8">
        {policy.sections.map((section) => (
          <section key={section.heading}>
            <h2 className="text-lg font-bold">{section.heading}</h2>
            <div className="mt-2 space-y-2.5 text-sm leading-relaxed text-ink/90">
              {section.body.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
