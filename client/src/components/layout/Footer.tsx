import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useStudio } from "../../app/StudioContext";
import { brandConfig } from "../../config/brand";

type FooterIconName =
  | "pin"
  | "phone"
  | "mail"
  | "headset"
  | "box"
  | "shield"
  | "truck"
  | "help"
  | "diamond"
  | "arrow-right"
  | "chevron-right"
  | "arrow-up"
  | "instagram"
  | "tiktok"
  | "facebook"
  | "youtube"
  | "pinterest"
  | "heart";

type SocialIconName = Extract<
  FooterIconName,
  "instagram" | "tiktok" | "facebook" | "youtube" | "pinterest"
>;

interface FooterIconProps {
  name: FooterIconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

/** Icon SVG nội bộ, không cần cài thêm thư viện icon. */
const FooterIcon: React.FC<FooterIconProps> = ({
  name,
  size = 22,
  strokeWidth = 1.6,
  className,
}) => {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
    focusable: false as const,
    className,
  };

  switch (name) {
    case "pin":
      return (
        <svg {...common}>
          <path d="M20 10.2c0 5.2-8 11.3-8 11.3S4 15.4 4 10.2a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      );
    case "phone":
      return (
        <svg {...common}>
          <path d="M7.2 3.5 9.5 7l-1.6 2a14.3 14.3 0 0 0 7.1 7.1l2-1.6 3.5 2.3-.8 3.3a2 2 0 0 1-2.2 1.5A17.5 17.5 0 0 1 2.4 6.7a2 2 0 0 1 1.5-2.2l3.3-1Z" />
        </svg>
      );
    case "mail":
      return (
        <svg {...common}>
          <rect x="2.8" y="4.8" width="18.4" height="14.4" rx="1.8" />
          <path d="m3.5 6 8.5 6.8L20.5 6" />
        </svg>
      );
    case "headset":
      return (
        <svg {...common}>
          <path d="M4 13v-2a8 8 0 0 1 16 0v2" />
          <rect x="3" y="12" width="4" height="7" rx="2" />
          <rect x="17" y="12" width="4" height="7" rx="2" />
          <path d="M19 19a4 4 0 0 1-4 3h-2" />
        </svg>
      );
    case "box":
      return (
        <svg {...common}>
          <path d="m12 2.8 9 4.8v9.1l-9 4.5-9-4.5V7.6l9-4.8Z" />
          <path d="m3.4 7.8 8.6 4.7 8.6-4.7M12 12.5v8.3M8 4.9l8.9 4.8" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path d="M12 2.5 20 5v6.2c0 5.1-3.3 8.4-8 10.3-4.7-1.9-8-5.2-8-10.3V5l8-2.5Z" />
          <path d="m8.5 11.8 2.3 2.3 4.8-5" />
        </svg>
      );
    case "truck":
      return (
        <svg {...common}>
          <path d="M2.5 6.5h12v11h-12zM14.5 10h4l3 3.2v4.3h-7" />
          <circle cx="7" cy="18.5" r="2" />
          <circle cx="18" cy="18.5" r="2" />
        </svg>
      );
    case "help":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9.5" />
          <path d="M9.6 9a2.5 2.5 0 1 1 4.4 1.6c-.9 1-2 1.3-2 3" />
          <path d="M12 17.3h.01" />
        </svg>
      );
    case "diamond":
      return (
        <svg {...common}>
          <path d="m3 8 4-5h10l4 5-9 13L3 8Z" />
          <path d="M3 8h18M7 3l2.5 5L12 21l2.5-13L17 3" />
        </svg>
      );
    case "arrow-right":
      return (
        <svg {...common}>
          <path d="M4 12h15M13 5l7 7-7 7" />
        </svg>
      );
    case "chevron-right":
      return (
        <svg {...common}>
          <path d="m9 5 7 7-7 7" />
        </svg>
      );
    case "arrow-up":
      return (
        <svg {...common}>
          <path d="M12 20V4M5 11l7-7 7 7" />
        </svg>
      );
    case "instagram":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.6" cy="6.6" r=".8" fill="currentColor" stroke="none" />
        </svg>
      );
    case "tiktok":
      return (
        <svg {...common}>
          <path d="M14 3v11.2a4.2 4.2 0 1 1-3.5-4.1M14 3c.5 3 2.3 4.8 5 5.2" />
        </svg>
      );
    case "facebook":
      return (
        <svg {...common}>
          <path d="M14.5 21v-8h3l.5-3h-3.5V8.1c0-.9.4-1.6 1.7-1.6h1.9V3.8c-.9-.1-1.8-.2-2.7-.2-2.8 0-4.6 1.7-4.6 4.8V10H8v3h2.8v8" />
        </svg>
      );
    case "youtube":
      return (
        <svg {...common}>
          <rect x="2.5" y="5" width="19" height="14" rx="4" />
          <path d="m10 9 5 3-5 3V9Z" fill="currentColor" stroke="none" />
        </svg>
      );
    case "pinterest":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9.5" />
          <path d="m10 19 2-7m0 0c-.5-2.7 3.8-4.2 4.5-1.1.7 3.2-3 5.4-5.2 3.1-2.1-2.2-.5-6.4 3.3-6.4" />
        </svg>
      );
    case "heart":
      return (
        <svg {...common} fill="currentColor" stroke="none">
          <path d="M20.8 8.8c0 5.1-8.8 10.3-8.8 10.3S3.2 13.9 3.2 8.8A4.6 4.6 0 0 1 12 6.4a4.6 4.6 0 0 1 8.8 2.4Z" />
        </svg>
      );
    default:
      return null;
  }
};

const exploreLinks = [
  { label: "Trang Chủ", to: "/" },
  { label: "Bộ Sưu Tập", to: "/collections" },
  { label: "Sản Phẩm", to: "/catalog" },
  { label: "Thiết Kế Riêng", to: "/custom-design" },
  { label: "Giỏ Hàng", to: "/cart" },
  { label: "Tài Khoản", to: "/account" },
];

const supportLinks = [
  { label: "Giỏ Hàng & Thanh Toán", to: "/cart", icon: "headset" as const },
  {
    label: "Đặt Thiết Kế Theo Yêu Cầu",
    to: "/custom-design",
    icon: "box" as const,
  },
  { label: "Thông Tin Tài Khoản", to: "/account", icon: "shield" as const },
  {
    label: "Tư Vấn & Hỗ Trợ",
    href: `mailto:${brandConfig.contact.email}?subject=${encodeURIComponent(
      "Tư vấn và hỗ trợ - Nail Atelier"
    )}`,
    icon: "headset" as const,
  },
  {
    label: "Câu Hỏi Thường Gặp",
    href: `mailto:${brandConfig.contact.email}?subject=${encodeURIComponent(
      "Câu hỏi thường gặp - Nail Atelier"
    )}`,
    icon: "help" as const,
  },
];

const topSocials: SocialIconName[] = [
  "instagram",
  "tiktok",
  "facebook",
  "youtube",
  "pinterest",
];

const bottomSocials: SocialIconName[] = [
  "instagram",
  "tiktok",
  "youtube",
  "facebook",
];

const socialLabels: Record<SocialIconName, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
  youtube: "YouTube",
  pinterest: "Pinterest",
};

/**
 * Footer Nail Atelier.
 * Giữ toàn bộ cấu trúc và style bằng Tailwind trong file TSX.
 * Ảnh trang trí được đặt tại: public/images/footer-floral-corners.png
 */
export const Footer: React.FC = () => {
  const { showToast } = useStudio();
  const [newsletterEmail, setNewsletterEmail] = useState("");

  const handleNewsletterSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const email = newsletterEmail.trim();

    if (!email) return;

    // Chưa có API newsletter trong source hiện tại, nên không thông báo đăng ký thành công giả.
    showToast(
      "Form nhận ưu đãi hiện chưa kết nối Backend. Email của bạn chưa được lưu vào hệ thống."
    );
  };

  const handleBackToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <footer
      aria-label="Thông tin cuối trang Nail Atelier"
      className="relative isolate mt-auto overflow-hidden border-t border-[#6A372F]/15 bg-gradient-to-br from-[#F2DFD7] via-[#F8EAE4] to-[#F1DED7] text-[#483734]/85"
    >
      {/* Ảnh cánh hoa PNG trong suốt ở hai mép footer. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-0 h-full max-h-[570px] bg-[url('/images/footer-floral-corners.png')] bg-[length:100%_100%] bg-top bg-no-repeat opacity-65 sm:opacity-95"
      />

      {/* Khu vực 4 cột chính */}
      <div className="relative z-10 mx-auto max-w-[1440px] px-5 py-12 sm:px-8 lg:px-12 lg:py-14">
        <div className="grid grid-cols-1 gap-y-10 md:grid-cols-2 lg:grid-cols-12 lg:gap-y-0">
          {/* Cột 1: Thương hiệu và thông tin liên hệ */}
          <section className="flex flex-col items-center text-center md:col-span-2 lg:col-span-4 lg:pr-8">
            <div className="relative font-serif-editorial text-5xl font-normal leading-none tracking-[-0.1em] text-[#714439]/80">
              <span aria-hidden="true">{brandConfig.monogram}</span>
              <span className="absolute -right-5 top-0 text-lg tracking-normal text-[#B98C68]">
                ✦
              </span>
            </div>

            <h2 className="mt-2 font-serif-editorial text-3xl font-medium uppercase tracking-[0.1em] text-[#54231F] sm:text-4xl">
              {brandConfig.name}
            </h2>

            <div className="my-3.5 flex w-full items-center justify-center gap-3.5 text-[#784B42]">
              <span className="h-px w-9 bg-[#704139]/50" />
              <em className="font-serif-editorial text-xl leading-none sm:text-2xl">
                Art in Every Detail
              </em>
              <span className="h-px w-9 bg-[#704139]/50" />
            </div>

            <p className="mx-auto max-w-md text-sm leading-relaxed text-[#433734]/80">
              {brandConfig.shortManifesto}
            </p>

            {/* Địa chỉ, số điện thoại và email */}
            <div className="mt-6 grid w-full max-w-[440px] grid-cols-1 gap-x-5 gap-y-3 text-left text-xs text-[#57332E] sm:grid-cols-[minmax(0,1fr)_auto]">
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  brandConfig.contact.address
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-w-0 items-start gap-2 transition hover:text-[#9C6251]"
              >
                <FooterIcon
                  name="pin"
                  size={18}
                  className="mt-0.5 shrink-0 text-[#632B26]"
                />
                <span>{brandConfig.contact.address}</span>
              </a>

              <a
                href={`tel:${brandConfig.contact.phone.replace(/[^\d+]/g, "")}`}
                className="inline-flex items-start gap-2 transition hover:text-[#9C6251] sm:whitespace-nowrap"
              >
                <FooterIcon
                  name="phone"
                  size={17}
                  className="mt-0.5 shrink-0 text-[#632B26]"
                />
                <span>{brandConfig.contact.phone}</span>
              </a>

              <a
                href={`mailto:${brandConfig.contact.email}`}
                className="inline-flex min-w-0 items-center gap-2 transition hover:text-[#9C6251] sm:col-span-2 sm:justify-self-center"
              >
                <FooterIcon
                  name="mail"
                  size={17}
                  className="shrink-0 text-[#632B26]"
                />
                <span className="break-all sm:break-normal">
                  {brandConfig.contact.email}
                </span>
              </a>
            </div>

            {/* Biểu tượng mạng xã hội: hiển thị trang trí vì brandConfig chưa khai báo URL. */}
            <div
              aria-label="Các nền tảng mạng xã hội"
              className="mt-7 flex items-center justify-center gap-3"
            >
              {topSocials.map((social) => (
                <span
                  key={social}
                  role="img"
                  aria-label={socialLabels[social]}
                  title={socialLabels[social]}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#6A3931]/60 bg-[#FFFAF7]/25 text-[#5F302B]"
                >
                  <FooterIcon name={social} size={18} />
                </span>
              ))}
            </div>
          </section>

          {/* Cột 2: Khám phá */}
          <nav
            aria-label="Khám phá Nail Atelier"
            className="border-t border-[#67322B]/20 pt-7 md:border-t-0 md:border-l md:pl-8 md:pt-0 lg:col-span-2 lg:px-7"
          >
            <h3 className="font-serif-editorial text-xl font-semibold uppercase tracking-[0.09em] text-[#542820]">
              Khám Phá
            </h3>
            <div className="mb-6 mt-3 h-px w-16 bg-[#67322B]/50" />
            <ul className="space-y-3 text-sm">
              {exploreLinks.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="group flex items-center justify-between gap-2 text-[#413835]/85 transition hover:pl-1 hover:text-[#612923]"
                  >
                    <span>{item.label}</span>
                    <FooterIcon
                      name="chevron-right"
                      size={16}
                      className="shrink-0 text-[#734B42]/60 transition group-hover:translate-x-1"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Cột 3: Hỗ trợ khách hàng */}
          <nav
            aria-label="Hỗ trợ khách hàng"
            className="border-t border-[#67322B]/20 pt-7 md:border-t-0 md:pt-0 lg:col-span-3 lg:border-l lg:px-8"
          >
            <h3 className="font-serif-editorial text-xl font-semibold uppercase tracking-[0.09em] text-[#542820]">
              Hỗ Trợ Khách Hàng
            </h3>
            <div className="mb-6 mt-3 h-px w-16 bg-[#67322B]/50" />
            <ul className="space-y-4 text-sm">
              {supportLinks.map((item) => (
                <li key={item.label}>
                  {item.to ? (
                    <Link
                      to={item.to}
                      className="flex items-center gap-4 text-[#413835]/90 transition hover:translate-x-1 hover:text-[#8E5144]"
                    >
                      <FooterIcon
                        name={item.icon}
                        size={24}
                        className="shrink-0 text-[#6C3D35]"
                      />
                      <span>{item.label}</span>
                    </Link>
                  ) : (
                    <a
                      href={item.href}
                      title="Mở email để gửi yêu cầu hỗ trợ"
                      className="flex items-center gap-4 text-[#413835]/90 transition hover:translate-x-1 hover:text-[#8E5144]"
                    >
                      <FooterIcon
                        name={item.icon}
                        size={24}
                        className="shrink-0 text-[#6C3D35]"
                      />
                      <span>{item.label}</span>
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </nav>

          {/* Cột 4: Đăng ký nhận ưu đãi và cam kết */}
          <section className="border-t border-[#67322B]/20 pt-7 md:border-t-0 md:border-l md:pl-8 md:pt-0 lg:col-span-3 lg:pl-8">
            <h3 className="font-serif-editorial text-xl font-semibold uppercase tracking-[0.09em] text-[#542820]">
              Đăng Ký Nhận Ưu Đãi
            </h3>
            <div className="mb-5 mt-3 h-px w-16 bg-[#67322B]/50" />
            <p className="mb-5 text-sm leading-relaxed text-[#413835]/80">
              Nhận thông tin về sản phẩm mới, khuyến mãi và những bộ nails độc
              quyền từ {brandConfig.name}.
            </p>

            <form
              onSubmit={handleNewsletterSubmit}
              className="flex min-h-[58px] items-center gap-3 rounded-full border border-[#764E44]/30 bg-[#FFFAF7]/75 p-1.5 pl-4 shadow-inner"
            >
              <FooterIcon
                name="mail"
                size={20}
                className="shrink-0 text-[#67352E]"
              />
              <label htmlFor="footer-newsletter-email" className="sr-only">
                Email nhận ưu đãi
              </label>
              <input
                id="footer-newsletter-email"
                name="email"
                type="email"
                required
                value={newsletterEmail}
                onChange={(event) => setNewsletterEmail(event.target.value)}
                placeholder="Nhập email của bạn"
                autoComplete="email"
                className="w-full min-w-0 bg-transparent py-1.5 text-sm text-[#4E3732] placeholder:text-[#574843]/55 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Gửi đăng ký nhận ưu đãi"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#551D1A] text-[#FFFAF7] transition hover:translate-x-0.5 hover:bg-[#8D5145] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#551D1A]"
              >
                <FooterIcon name="arrow-right" size={20} />
              </button>
            </form>

            {/* Ba cam kết dịch vụ */}
            <div className="mt-8 grid grid-cols-3 text-center text-xs text-[#413835]/80">
              <div className="flex flex-col items-center gap-2 px-1">
                <FooterIcon
                  name="diamond"
                  size={28}
                  className="text-[#673B34]"
                />
                <span className="leading-snug">
                  Sản phẩm
                  <br />
                  chất lượng
                </span>
              </div>
              <div className="flex flex-col items-center gap-2 border-l border-[#67322B]/20 px-1">
                <FooterIcon
                  name="truck"
                  size={28}
                  className="text-[#673B34]"
                />
                <span className="leading-snug">
                  Giao hàng
                  <br />
                  nhanh chóng
                </span>
              </div>
              <div className="flex flex-col items-center gap-2 border-l border-[#67322B]/20 px-1">
                <FooterIcon
                  name="headset"
                  size={28}
                  className="text-[#673B34]"
                />
                <span className="leading-snug">
                  Hỗ trợ
                  <br />
                  tận tâm
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Thanh thông tin cuối Footer */}
      <div className="relative z-10 border-t border-[#67322B]/35 bg-[#E5C7BC]/45">
        <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-4 px-5 py-5 text-xs text-[#56352F] sm:px-8 lg:flex-row lg:px-12">
          <div className="flex flex-wrap items-center justify-center gap-3 text-center">
            <span>
              © {new Date().getFullYear()} {brandConfig.name}. All rights
              reserved.
            </span>
            <span className="hidden h-7 w-px bg-[#67322B]/25 sm:inline-block" />
            <span className="inline-flex items-center gap-1.5">
              Thiết kế bởi {brandConfig.name}
              <FooterIcon
                name="heart"
                size={14}
                className="text-[#64251F]"
              />
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <div
              aria-label="Phương thức thanh toán hỗ trợ"
              className="flex items-center gap-2.5"
            >
              <span>Thanh toán:</span>
              <span
                aria-label="MoMo"
                className="inline-flex h-9 w-9 flex-col items-center justify-center rounded bg-[#B91F65] text-[10px] font-extrabold leading-[10px] tracking-tighter text-white"
              >
                <span>Mo</span>
                <span>Mo</span>
              </span>
              <span className="inline-flex min-h-[34px] items-center rounded bg-white/60 px-2.5 text-[11px] font-bold text-[#315D9B]">
                Chuyển khoản
              </span>
              <span className="inline-flex min-h-[34px] items-center rounded border border-[#633A32]/20 bg-white/70 px-2.5 text-xs font-extrabold text-[#633A32]">
                COD
              </span>
            </div>

            <div className="flex items-center gap-3 border-[#67322B]/25 lg:border-l lg:pl-5">
              <span className="hidden sm:inline">Kết nối với chúng tôi:</span>
              <div
                className="flex items-center gap-2"
                aria-label="Các biểu tượng mạng xã hội"
              >
                {bottomSocials.map((social) => (
                  <span
                    key={social}
                    role="img"
                    aria-label={socialLabels[social]}
                    title={socialLabels[social]}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#6A3931]/60 bg-[#FFFAF7]/25 text-[#5F302B]"
                  >
                    <FooterIcon name={social} size={17} />
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleBackToTop}
              aria-label="Về đầu trang"
              title="Về đầu trang"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#67322B]/50 bg-[#FFFAF7]/35 text-[#642D26] transition hover:-translate-y-1 hover:bg-[#5B211D] hover:text-[#FFFAF7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#551D1A]"
            >
              <FooterIcon name="arrow-up" size={20} />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
