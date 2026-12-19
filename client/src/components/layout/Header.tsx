import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimeMotionMode, useStudio } from "../../app/StudioContext";
import { brandConfig } from "../../config/brand";
import { useAuth } from "../../features/auth/AuthProvider";

export const Header: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated, logout } = useAuth();
  const {
    animeMode,
    setAnimeMode,
    cartTotalQuantity,
    openCart,
    demoUserEmail,
    setDemoSession,
    showToast,
  } = useStudio();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const accountRef = useRef<HTMLDivElement>(null);
  const displayRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeEmail = user?.email || demoUserEmail;
  const accountName = activeEmail?.split("@")[0] || "";
  const accountInitial = accountName.charAt(0).toUpperCase() || "A";

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;

      if (!accountRef.current?.contains(target)) {
        setAccountOpen(false);
      }

      if (!displayRef.current?.contains(target)) {
        setDisplayOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const scrollToSection = (sectionId: string) => {
    setMobileOpen(false);

    if (location.pathname !== "/") {
      navigate("/");
      window.setTimeout(() => {
        document
          .getElementById(sectionId)
          ?.scrollIntoView({ behavior: "smooth" });
      }, 120);
      return;
    }

    document
      .getElementById(sectionId)
      ?.scrollIntoView({ behavior: "smooth" });
  };

  const handleLogout = async () => {
    try {
      if (isAuthenticated) {
        await logout();
      }
    } catch {
      // Backend có thể đang tắt trong chế độ demo.
    }

    setDemoSession(null, "CUSTOMER");
    setAccountOpen(false);
    showToast("Đã đăng xuất khỏi phiên làm việc.");
    navigate("/");
  };

  const handleSearchSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = searchQuery.trim();
    if (q) {
      navigate(`/catalog?q=${encodeURIComponent(q)}`);
      setSearchOpen(false);
      setSearchQuery("");
      setMobileOpen(false);
    }
  };

  const toggleSearch = () => {
    setSearchOpen((open) => {
      const next = !open;
      if (next) {
        setTimeout(() => searchInputRef.current?.focus(), 50);
      }
      return next;
    });
  };

  const isActive = (path: string) => {
    if (path === "/") return location.pathname === "/";
    return location.pathname.startsWith(path);
  };

  const navClass =
    "whitespace-nowrap text-[13px] font-medium text-[#342A2A]/75 transition hover:text-[#342A2A]";

  return (
    <header className="sticky top-0 z-50 border-b border-[#342A2A]/10 bg-[#F7F1EA]/95 backdrop-blur-md">
      <div className="mx-auto flex min-h-[76px] max-w-7xl items-center gap-5 px-4 sm:px-6 lg:gap-8">
        {/* Menu di động */}
        <button
          type="button"
          aria-label={mobileOpen ? "Đóng menu" : "Mở menu"}
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((open) => !open)}
          className="shrink-0 text-xl text-[#342A2A] lg:hidden"
        >
          {mobileOpen ? "×" : "☰"}
        </button>

        {/* Thương hiệu */}
        <button
          id="nav-brand-home"
          type="button"
          onClick={() => scrollToSection("hero-section")}
          className="shrink-0 text-left group"
        >
          <span className="block font-serif-editorial text-[22px] font-semibold uppercase tracking-[0.13em] text-[#342A2A] transition group-hover:text-[#B98C68] sm:text-[25px]">
            {brandConfig.name}
          </span>
          <span className="mt-1 block text-[9px] uppercase tracking-[0.2em] text-[#342A2A]/55">
            Nude Luxury · Cinematic Editorial
          </span>
        </button>

        {/* Điều hướng chính — một hàng trên màn hình lớn */}
        <nav
          className="ml-auto hidden items-center gap-5 lg:flex xl:gap-7"
          aria-label="Điều hướng chính"
        >
          <button
            type="button"
            onClick={() => scrollToSection("hero-section")}
            className={`${navClass} ${isActive("/") ? "text-[#342A2A]" : ""
              }`}
          >
            Trang chủ
          </button>

          <button
            type="button"
            onClick={() => scrollToSection("featured-section")}
            className={navClass}
          >
            Sản phẩm
          </button>

          <Link
            to="/collections"
            className={`${navClass} ${isActive("/collections") ? "text-[#342A2A]" : ""
              }`}
          >
            Bộ sưu tập
          </Link>

          <Link
            to="/catalog"
            className={`${navClass} ${isActive("/catalog") ? "text-[#342A2A]" : ""
              }`}
          >
            Danh mục
          </Link>

          <Link to="/appointments" className={`${navClass} ${isActive("/appointments") ? "text-[#342A2A]" : ""}`}>Đặt lịch</Link>

          <Link
            id="nav-custom-cta"
            to="/custom-design"
            className="whitespace-nowrap rounded-lg border border-[#B98C68]/60 px-3 py-2 text-[13px] font-semibold text-[#70563F] transition hover:bg-[#E8D4C9]/60"
          >
            Đặt thiết kế riêng
          </Link>
        </nav>

        {/* Tìm kiếm, hiệu ứng, tài khoản và giỏ hàng */}
        <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
          <button
            type="button"
            aria-label="Tìm kiếm"
            onClick={toggleSearch}
            className="hidden h-10 w-10 items-center justify-center rounded-full border border-[#342A2A]/15 text-lg transition hover:bg-[#E8D4C9]/60 sm:inline-flex"
          >
            ⌕
          </button>

          {/* Bộ chọn hiệu ứng được thu gọn để không chiếm chỗ ở thanh chính */}
          <div ref={displayRef} className="relative hidden sm:block">
            <button
              type="button"
              aria-label="Tùy chọn hiển thị"
              aria-expanded={displayOpen}
              onClick={() => setDisplayOpen((open) => !open)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#342A2A]/15 text-lg transition hover:bg-[#E8D4C9]/60"
            >
              ✧
            </button>

            {displayOpen && (
              <div className="absolute right-0 top-[calc(100%+10px)] w-72 rounded-xl border border-[#342A2A]/10 bg-[#FFFCF8] p-4 shadow-xl">
                <label
                  htmlFor="anime-mode-select"
                  className="mb-2 block text-sm font-semibold text-[#342A2A]"
                >
                  Hiệu ứng nền
                </label>
                <select
                  id="anime-mode-select"
                  value={animeMode}
                  onChange={(event) =>
                    setAnimeMode(event.target.value as AnimeMotionMode)
                  }
                  className="w-full rounded-lg border border-[#B98C68]/40 bg-[#F7F1EA] px-3 py-2 text-sm"
                >
                  <option value="sakura-gold">
                    Cánh hoa Sakura &amp; bụi vàng
                  </option>
                  <option value="prism-silk">
                    Luồng sáng lụa &amp; tinh thể
                  </option>
                  <option value="minimal">
                    Tắt chuyển động
                  </option>
                </select>
              </div>
            )}
          </div>

          {/* Tài khoản */}
          {activeEmail ? (
            <div ref={accountRef} className="relative">
              <button
                type="button"
                aria-label="Mở menu tài khoản"
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen((open) => !open)}
                className="flex h-10 max-w-[145px] items-center gap-2 rounded-full border border-[#B98C68]/45 px-2 py-1 transition hover:bg-[#E8D4C9]/60"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#B98C68] text-xs font-semibold text-white">
                  {accountInitial}
                </span>
                <span
                  title={activeEmail}
                  className="hidden max-w-[76px] truncate text-xs font-semibold text-[#342A2A] sm:block"
                >
                  {accountName}
                </span>
                <span className="text-xs text-[#342A2A]/60">⌄</span>
              </button>

              {accountOpen && (
                <div className="absolute right-0 top-[calc(100%+10px)] w-64 overflow-hidden rounded-xl border border-[#342A2A]/10 bg-[#FFFCF8] shadow-xl">
                  <div className="border-b border-[#342A2A]/10 px-4 py-3">
                    <p className="truncate text-sm font-semibold text-[#342A2A]">
                      {accountName}
                    </p>
                    <p className="break-all text-xs text-[#342A2A]/60">
                      {activeEmail}
                    </p>
                  </div>

                  <Link
                    to="/account"
                    onClick={() => setAccountOpen(false)}
                    className="block px-4 py-3 text-sm hover:bg-[#E8D4C9]/50"
                  >
                    Tài khoản của tôi
                  </Link>

                  <Link
                    to="/account/orders"
                    onClick={() => setAccountOpen(false)}
                    className="block px-4 py-3 text-sm hover:bg-[#E8D4C9]/50"
                  >
                    Đơn hàng
                  </Link>

                  {user?.role === "ADMIN" && (
                    <Link
                      to="/admin"
                      onClick={() => setAccountOpen(false)}
                      className="block px-4 py-3 text-sm hover:bg-[#E8D4C9]/50"
                    >
                      Quản trị
                    </Link>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="w-full border-t border-[#342A2A]/10 px-4 py-3 text-left text-sm hover:bg-[#E8D4C9]/50"
                  >
                    Đăng xuất
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              id="btn-open-auth"
              type="button"
              onClick={() => navigate("/login")}
              className="hidden rounded-full border border-[#B98C68]/45 px-3.5 py-2 text-xs font-semibold text-[#342A2A] transition hover:bg-[#E8D4C9]/60 sm:inline-flex"
            >
              Đăng nhập
            </button>
          )}

          {/* Giỏ hàng */}
          <button
            id="btn-open-cart"
            type="button"
            onClick={openCart}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#342A2A] px-3.5 py-2.5 text-xs font-semibold text-[#FFFCF8] transition hover:bg-[#B98C68]"
          >
            <span className="hidden sm:inline">Giỏ hàng</span>
            <span className="sm:hidden">Giỏ</span>
            <span
              id="cart-count-badge"
              className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#E8B7B1] text-[11px] font-bold text-[#342A2A]"
            >
              {cartTotalQuantity}
            </span>
          </button>
        </div>
      </div>

      {/* Search overlay */}
      {searchOpen && (
        <div className="absolute inset-x-0 top-full z-40 border-b border-[#342A2A]/10 bg-[#F7F1EA]/98 backdrop-blur-md shadow-lg">
          <form
            onSubmit={handleSearchSubmit}
            className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6"
          >
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tên, kỹ thuật, bộ sưu tập..."
              className="flex-1 rounded-xl border border-[#342A2A]/15 bg-[#FFFCF8] px-4 py-2.5 text-sm text-[#342A2A] placeholder-[#342A2A]/40 focus:border-[#B98C68] focus:outline-none"
            />
            <button
              type="submit"
              className="shrink-0 rounded-full bg-[#342A2A] px-5 py-2.5 text-xs font-semibold text-[#FFFCF8] transition hover:bg-[#B98C68]"
            >
              Tìm kiếm
            </button>
            <button
              type="button"
              onClick={() => { setSearchOpen(false); setSearchQuery(""); }}
              className="shrink-0 rounded-full border border-[#342A2A]/15 px-3 py-2.5 text-xs text-[#342A2A]/70 transition hover:bg-[#E8D4C9]/60"
            >
              Đóng
            </button>
          </form>
        </div>
      )}

      {/* Menu trên điện thoại */}
      {mobileOpen && (
        <nav
          className="border-t border-[#342A2A]/10 bg-[#F7F1EA] px-4 py-3 lg:hidden"
          aria-label="Điều hướng điện thoại"
        >
          <div className="mx-auto grid max-w-7xl grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => scrollToSection("hero-section")}
              className="rounded-lg px-3 py-2.5 text-left text-sm hover:bg-[#E8D4C9]/60"
            >
              Trang chủ
            </button>

            <button
              type="button"
              onClick={() => scrollToSection("featured-section")}
              className="rounded-lg px-3 py-2.5 text-left text-sm hover:bg-[#E8D4C9]/60"
            >
              Sản phẩm
            </button>

            <Link
              to="/collections"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2.5 text-sm hover:bg-[#E8D4C9]/60"
            >
              Bộ sưu tập
            </Link>

            <Link
              to="/catalog"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2.5 text-sm hover:bg-[#E8D4C9]/60"
            >
              Danh mục
            </Link>

            <Link
              to="/custom-design"
              onClick={() => setMobileOpen(false)}
              className="col-span-2 rounded-lg px-3 py-2.5 text-sm font-semibold text-[#B98C68] hover:bg-[#E8D4C9]/60"
            >
              Đặt thiết kế riêng
            </Link>

            {!activeEmail && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  navigate("/login");
                }}
                className="col-span-2 rounded-lg border border-[#B98C68]/45 px-3 py-2.5 text-left text-sm"
              >
                Đăng nhập
              </button>
            )}
          </div>
        </nav>
      )}
    </header>
  );
};