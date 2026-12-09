// custom: screenshot for the support chat. The screens are frozen with GDI
// (works in Remote Desktop sessions too), the user selects an area, and it is
// encoded with the Windows Imaging Component.
#include "platform/windows/gui/support_screenshot.h"

#include <windows.h>
#include <wincodec.h>
#include <wrl/client.h>

#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstring>
#include <cwchar>

#pragma comment(lib, "windowscodecs.lib")

namespace crossdesk {
namespace {

using Microsoft::WRL::ComPtr;

bool CaptureBgra(std::vector<uint8_t>* pixels, UINT* width, UINT* height) {
  const int x = GetSystemMetrics(SM_XVIRTUALSCREEN);
  const int y = GetSystemMetrics(SM_YVIRTUALSCREEN);
  const int w = GetSystemMetrics(SM_CXVIRTUALSCREEN);
  const int h = GetSystemMetrics(SM_CYVIRTUALSCREEN);
  if (w <= 0 || h <= 0 || w > 16384 || h > 16384) return false;
  HDC screen = GetDC(nullptr);
  if (!screen) return false;
  HDC memory = CreateCompatibleDC(screen);
  HBITMAP bitmap = memory ? CreateCompatibleBitmap(screen, w, h) : nullptr;
  bool ok = false;
  if (bitmap) {
    const HGDIOBJ previous = SelectObject(memory, bitmap);
    const bool copied = BitBlt(memory, 0, 0, w, h, screen, x, y, SRCCOPY | CAPTUREBLT) != 0;
    SelectObject(memory, previous);  // GetDIBits needs the bitmap deselected.
    if (copied) {
      BITMAPINFO info{};
      info.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
      info.bmiHeader.biWidth = w;
      info.bmiHeader.biHeight = -h;  // top-down rows
      info.bmiHeader.biPlanes = 1;
      info.bmiHeader.biBitCount = 32;
      info.bmiHeader.biCompression = BI_RGB;
      pixels->assign(static_cast<size_t>(w) * h * 4, 0);
      ok = GetDIBits(memory, bitmap, 0, h, pixels->data(), &info, DIB_RGB_COLORS) == h;
    }
    DeleteObject(bitmap);
  }
  if (memory) DeleteDC(memory);
  ReleaseDC(nullptr, screen);
  *width = static_cast<UINT>(w);
  *height = static_cast<UINT>(h);
  return ok;
}

ComPtr<IWICBitmapSource> Scaled(IWICImagingFactory* factory, IWICBitmapSource* source,
                                UINT max_width, const WICPixelFormatGUID& format) {
  UINT w = 0, h = 0;
  if (FAILED(source->GetSize(&w, &h)) || !w || !h) return nullptr;
  ComPtr<IWICBitmapSource> current = source;
  if (w > max_width) {
    ComPtr<IWICBitmapScaler> scaler;
    const UINT sh = std::max<UINT>(1, static_cast<UINT>(static_cast<double>(h) * max_width / w));
    if (FAILED(factory->CreateBitmapScaler(&scaler)) ||
        FAILED(scaler->Initialize(source, max_width, sh, WICBitmapInterpolationModeFant)))
      return nullptr;
    current = scaler;
  }
  ComPtr<IWICFormatConverter> converter;
  if (FAILED(factory->CreateFormatConverter(&converter)) ||
      FAILED(converter->Initialize(current.Get(), format, WICBitmapDitherTypeNone, nullptr,
                                   0.0, WICBitmapPaletteTypeCustom)))
    return nullptr;
  return converter;
}

bool EncodeJpeg(IWICImagingFactory* factory, IWICBitmapSource* source, float quality,
                std::string* out) {
  ComPtr<IStream> stream;
  ComPtr<IWICBitmapEncoder> encoder;
  ComPtr<IWICBitmapFrameEncode> frame;
  ComPtr<IPropertyBag2> options;
  if (FAILED(CreateStreamOnHGlobal(nullptr, TRUE, &stream)) ||
      FAILED(factory->CreateEncoder(GUID_ContainerFormatJpeg, nullptr, &encoder)) ||
      FAILED(encoder->Initialize(stream.Get(), WICBitmapEncoderNoCache)) ||
      FAILED(encoder->CreateNewFrame(&frame, &options)))
    return false;
  PROPBAG2 option{};
  option.pstrName = const_cast<LPOLESTR>(L"ImageQuality");
  VARIANT value;
  VariantInit(&value);
  value.vt = VT_R4;
  value.fltVal = quality;
  options->Write(1, &option, &value);
  UINT w = 0, h = 0;
  WICPixelFormatGUID format = GUID_WICPixelFormat24bppBGR;
  if (FAILED(frame->Initialize(options.Get())) || FAILED(source->GetSize(&w, &h)) ||
      FAILED(frame->SetSize(w, h)) || FAILED(frame->SetPixelFormat(&format)) ||
      FAILED(frame->WriteSource(source, nullptr)) || FAILED(frame->Commit()) ||
      FAILED(encoder->Commit()))
    return false;
  STATSTG stat{};
  HGLOBAL global = nullptr;
  if (FAILED(stream->Stat(&stat, STATFLAG_NONAME)) ||
      FAILED(GetHGlobalFromStream(stream.Get(), &global)) || stat.cbSize.HighPart)
    return false;
  const void* data = GlobalLock(global);
  if (!data) return false;
  out->assign(static_cast<const char*>(data), stat.cbSize.LowPart);
  GlobalUnlock(global);
  return !out->empty();
}

// Encodes a top-down BGRA image (smaller and softer until it fits) and makes
// the chat preview.
bool Encode(std::vector<uint8_t>& pixels, UINT w, UINT h, SupportScreenshot* out,
            size_t max_bytes) {
  ComPtr<IWICImagingFactory> factory;
  ComPtr<IWICBitmap> bitmap;
  if (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER,
                              IID_PPV_ARGS(&factory))) ||
      FAILED(factory->CreateBitmapFromMemory(w, h, GUID_WICPixelFormat32bppBGR, w * 4,
                                             static_cast<UINT>(pixels.size()),
                                             pixels.data(), &bitmap)))
    return false;
  constexpr struct { UINT width; float quality; } kAttempts[] = {
      {1920, 0.75f}, {1600, 0.6f}, {1280, 0.5f}, {1024, 0.4f}};
  bool encoded = false;
  for (const auto& attempt : kAttempts) {
    const auto source = Scaled(factory.Get(), bitmap.Get(), attempt.width,
                               GUID_WICPixelFormat24bppBGR);
    if (!source || !EncodeJpeg(factory.Get(), source.Get(), attempt.quality, &out->jpeg))
      return false;
    if (out->jpeg.size() <= max_bytes) {
      encoded = true;
      break;
    }
  }
  if (!encoded) return false;
  const auto preview = Scaled(factory.Get(), bitmap.Get(), 320, GUID_WICPixelFormat32bppRGBA);
  UINT pw = 0, ph = 0;
  if (!preview || FAILED(preview->GetSize(&pw, &ph))) return false;
  out->preview_rgba.assign(static_cast<size_t>(pw) * ph * 4, 0);
  if (FAILED(preview->CopyPixels(nullptr, pw * 4, static_cast<UINT>(out->preview_rgba.size()),
                                 out->preview_rgba.data())))
    return false;
  for (size_t i = 3; i < out->preview_rgba.size(); i += 4) out->preview_rgba[i] = 255;
  out->preview_width = pw;
  out->preview_height = ph;
  return true;
}

// ---- Selection overlay -----------------------------------------------------

constexpr wchar_t kOverlayClass[] = L"CrossDeskSupportSelection";
constexpr UINT_PTR kTimeoutTimer = 1;
constexpr UINT kTimeoutMs = 3 * 60 * 1000;  // closes itself if forgotten
std::atomic<HWND> g_overlay{nullptr};

struct Overlay {
  int x = 0, y = 0, w = 0, h = 0;  // virtual screen, physical pixels
  HDC bright = nullptr, dim = nullptr;
  std::wstring hint;
  bool dragging = false;
  POINT a{}, b{};
  bool accepted = false;
  RECT result{};
};

RECT Normalized(POINT a, POINT b) {
  return {std::min(a.x, b.x), std::min(a.y, b.y), std::max(a.x, b.x), std::max(a.y, b.y)};
}

void Paint(HWND window, Overlay* o) {
  PAINTSTRUCT ps;
  HDC target = BeginPaint(window, &ps);
  HDC buffer = CreateCompatibleDC(target);
  HBITMAP surface = CreateCompatibleBitmap(target, o->w, o->h);
  if (buffer && surface) {
    const HGDIOBJ old = SelectObject(buffer, surface);
    BitBlt(buffer, 0, 0, o->w, o->h, o->dim, 0, 0, SRCCOPY);
    if (o->dragging) {
      const RECT r = Normalized(o->a, o->b);
      const int rw = r.right - r.left, rh = r.bottom - r.top;
      if (rw > 0 && rh > 0) {
        BitBlt(buffer, r.left, r.top, rw, rh, o->bright, r.left, r.top, SRCCOPY);
        HPEN pen = CreatePen(PS_SOLID, 2, RGB(0, 120, 215));
        const HGDIOBJ old_pen = SelectObject(buffer, pen);
        const HGDIOBJ old_brush = SelectObject(buffer, GetStockObject(NULL_BRUSH));
        Rectangle(buffer, r.left - 1, r.top - 1, r.right + 1, r.bottom + 1);
        SelectObject(buffer, old_brush);
        SelectObject(buffer, old_pen);
        DeleteObject(pen);
        // Size label under the selection.
        wchar_t size[32];
        swprintf_s(size, L"%d x %d", rw, rh);
        SetBkMode(buffer, OPAQUE);
        SetBkColor(buffer, RGB(0, 120, 215));
        SetTextColor(buffer, RGB(255, 255, 255));
        TextOutW(buffer, r.left, std::min<int>(r.bottom + 4, o->h - 20), size,
                 static_cast<int>(wcslen(size)));
      }
    }
    // Instructions at the top centre of the primary monitor (screen 0,0).
    NONCLIENTMETRICSW metrics{sizeof(metrics)};
    SystemParametersInfoW(SPI_GETNONCLIENTMETRICS, sizeof(metrics), &metrics, 0);
    metrics.lfMessageFont.lfHeight = metrics.lfMessageFont.lfHeight * 3 / 2;
    HFONT font = CreateFontIndirectW(&metrics.lfMessageFont);
    const HGDIOBJ old_font = SelectObject(buffer, font);
    RECT text{0, 0, 0, 0};
    DrawTextW(buffer, o->hint.c_str(), -1, &text, DT_CALCRECT | DT_SINGLELINE);
    const int primary_w = GetSystemMetrics(SM_CXSCREEN);
    const int tw = text.right + 32, th = text.bottom + 16;
    RECT box{-o->x + (primary_w - tw) / 2, -o->y + 24, 0, 0};
    box.right = box.left + tw;
    box.bottom = box.top + th;
    HBRUSH background = CreateSolidBrush(RGB(32, 32, 32));
    FillRect(buffer, &box, background);
    DeleteObject(background);
    SetBkMode(buffer, TRANSPARENT);
    SetTextColor(buffer, RGB(255, 255, 255));
    DrawTextW(buffer, o->hint.c_str(), -1, &box, DT_CENTER | DT_VCENTER | DT_SINGLELINE);
    SelectObject(buffer, old_font);
    DeleteObject(font);
    BitBlt(target, 0, 0, o->w, o->h, buffer, 0, 0, SRCCOPY);
    SelectObject(buffer, old);
  }
  if (surface) DeleteObject(surface);
  if (buffer) DeleteDC(buffer);
  EndPaint(window, &ps);
}

LRESULT CALLBACK OverlayProc(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
  auto* o = reinterpret_cast<Overlay*>(GetWindowLongPtrW(window, GWLP_USERDATA));
  if (message == WM_NCCREATE) {
    o = static_cast<Overlay*>(reinterpret_cast<CREATESTRUCTW*>(lparam)->lpCreateParams);
    SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(o));
  }
  if (!o) return DefWindowProcW(window, message, wparam, lparam);
  const POINT point{static_cast<short>(LOWORD(lparam)), static_cast<short>(HIWORD(lparam))};
  switch (message) {
    case WM_SETCURSOR:
      SetCursor(LoadCursorW(nullptr, IDC_CROSS));
      return TRUE;
    case WM_ERASEBKGND:
      return 1;
    case WM_PAINT:
      Paint(window, o);
      return 0;
    case WM_LBUTTONDOWN:
      SetCapture(window);
      o->dragging = true;
      o->a = o->b = point;
      InvalidateRect(window, nullptr, FALSE);
      return 0;
    case WM_MOUSEMOVE:
      if (o->dragging) {
        o->b = point;
        InvalidateRect(window, nullptr, FALSE);
      }
      return 0;
    case WM_LBUTTONUP:
      if (!o->dragging) return 0;
      ReleaseCapture();
      o->dragging = false;
      o->b = point;
      {
        RECT r = Normalized(o->a, o->b);
        r.left = std::max<LONG>(r.left, 0);
        r.top = std::max<LONG>(r.top, 0);
        r.right = std::min<LONG>(r.right, o->w);
        r.bottom = std::min<LONG>(r.bottom, o->h);
        if (r.right - r.left >= 8 && r.bottom - r.top >= 8) {
          o->result = r;
          o->accepted = true;
          DestroyWindow(window);
          return 0;
        }
      }
      InvalidateRect(window, nullptr, FALSE);  // a click: start again
      return 0;
    case WM_KEYDOWN:
      if (wparam == VK_RETURN) {
        o->result = {0, 0, o->w, o->h};
        o->accepted = true;
        DestroyWindow(window);
      } else if (wparam == VK_ESCAPE) {
        DestroyWindow(window);
      }
      return 0;
    case WM_RBUTTONUP:
    case WM_CLOSE:
    case WM_TIMER:
      DestroyWindow(window);
      return 0;
    case WM_DESTROY:
      g_overlay = nullptr;
      PostQuitMessage(0);
      return 0;
  }
  return DefWindowProcW(window, message, wparam, lparam);
}

HBITMAP Bitmap(const std::vector<uint8_t>& pixels, int w, int h, HDC* dc) {
  BITMAPINFO info{};
  info.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
  info.bmiHeader.biWidth = w;
  info.bmiHeader.biHeight = -h;
  info.bmiHeader.biPlanes = 1;
  info.bmiHeader.biBitCount = 32;
  info.bmiHeader.biCompression = BI_RGB;
  void* bits = nullptr;
  HBITMAP bitmap = CreateDIBSection(nullptr, &info, DIB_RGB_COLORS, &bits, nullptr, 0);
  if (!bitmap || !bits) return nullptr;
  std::memcpy(bits, pixels.data(), pixels.size());
  *dc = CreateCompatibleDC(nullptr);
  if (*dc) SelectObject(*dc, bitmap);
  return bitmap;
}

// Returns false if the user cancelled; *selection is in image pixels.
bool Select(const std::vector<uint8_t>& pixels, int w, int h, const std::wstring& hint,
            RECT* selection, bool* failed) {
  *failed = true;
  std::vector<uint8_t> darker(pixels);
  for (size_t i = 0; i < darker.size(); ++i)
    if (i % 4 != 3) darker[i] = static_cast<uint8_t>(darker[i] * 45 / 100);
  Overlay o;
  o.x = GetSystemMetrics(SM_XVIRTUALSCREEN);
  o.y = GetSystemMetrics(SM_YVIRTUALSCREEN);
  o.w = w;
  o.h = h;
  o.hint = hint;
  HBITMAP bright = Bitmap(pixels, w, h, &o.bright);
  HBITMAP dim = Bitmap(darker, w, h, &o.dim);
  bool result = false;
  if (bright && dim && o.bright && o.dim) {
    const HINSTANCE instance = GetModuleHandleW(nullptr);
    WNDCLASSEXW cls{sizeof(cls)};
    cls.lpfnWndProc = OverlayProc;
    cls.hInstance = instance;
    cls.lpszClassName = kOverlayClass;
    RegisterClassExW(&cls);  // fails harmlessly if already registered
    HWND window = CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW, kOverlayClass,
                                  L"CrossDesk", WS_POPUP, o.x, o.y, w, h, nullptr,
                                  nullptr, instance, &o);
    if (window) {
      *failed = false;
      g_overlay = window;
      SetTimer(window, kTimeoutTimer, kTimeoutMs, nullptr);
      ShowWindow(window, SW_SHOW);
      SetForegroundWindow(window);
      SetFocus(window);
      MSG message;
      while (GetMessageW(&message, nullptr, 0, 0) > 0) {
        TranslateMessage(&message);
        DispatchMessageW(&message);
      }
      result = o.accepted;
      *selection = o.result;
    }
  }
  if (o.bright) DeleteDC(o.bright);
  if (o.dim) DeleteDC(o.dim);
  if (bright) DeleteObject(bright);
  if (dim) DeleteObject(dim);
  return result;
}

SupportScreenshotStatus Run(SupportScreenshot* out, size_t max_bytes, const std::wstring& hint) {
  std::vector<uint8_t> pixels;
  UINT w = 0, h = 0;
  if (!CaptureBgra(&pixels, &w, &h)) return SupportScreenshotStatus::kFailed;
  RECT r{};
  bool failed = false;
  if (!Select(pixels, static_cast<int>(w), static_cast<int>(h), hint, &r, &failed))
    return failed ? SupportScreenshotStatus::kFailed : SupportScreenshotStatus::kCancelled;
  const UINT cw = static_cast<UINT>(r.right - r.left);
  const UINT ch = static_cast<UINT>(r.bottom - r.top);
  std::vector<uint8_t> crop(static_cast<size_t>(cw) * ch * 4);
  for (UINT row = 0; row < ch; ++row)
    std::memcpy(crop.data() + static_cast<size_t>(row) * cw * 4,
                pixels.data() + (static_cast<size_t>(r.top + row) * w + r.left) * 4,
                static_cast<size_t>(cw) * 4);
  return Encode(crop, cw, ch, out, max_bytes) ? SupportScreenshotStatus::kOk
                                              : SupportScreenshotStatus::kFailed;
}

}  // namespace

SupportScreenshot SelectSupportScreenshot(size_t max_bytes, const std::string& hint) {
  SupportScreenshot out;
  std::wstring wide(hint.size(), L'\0');
  const int n = MultiByteToWideChar(CP_UTF8, 0, hint.data(), static_cast<int>(hint.size()),
                                    wide.data(), static_cast<int>(wide.size()));
  wide.resize(n > 0 ? n : 0);
  const HRESULT com = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  const auto status = Run(&out, max_bytes, wide);  // COM objects are released here
  if (SUCCEEDED(com)) CoUninitialize();
  if (status != SupportScreenshotStatus::kOk) out = {};
  out.status = status;
  return out;
}

void CancelSupportScreenshotSelection() {
  if (HWND window = g_overlay.load()) PostMessageW(window, WM_CLOSE, 0, 0);
}

}  // namespace crossdesk
