// custom: screenshot for the support chat, captured with GDI (works in Remote
// Desktop sessions too) and encoded with the Windows Imaging Component.
#include "platform/windows/gui/support_screenshot.h"

#include <windows.h>
#include <wincodec.h>
#include <wrl/client.h>

#include <algorithm>
#include <cstring>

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

bool Capture(SupportScreenshot* out, size_t max_bytes) {
  std::vector<uint8_t> pixels;
  UINT w = 0, h = 0;
  if (!CaptureBgra(&pixels, &w, &h)) return false;
  ComPtr<IWICImagingFactory> factory;
  ComPtr<IWICBitmap> bitmap;
  if (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER,
                              IID_PPV_ARGS(&factory))) ||
      FAILED(factory->CreateBitmapFromMemory(w, h, GUID_WICPixelFormat32bppBGR, w * 4,
                                             static_cast<UINT>(pixels.size()),
                                             pixels.data(), &bitmap)))
    return false;
  // Smaller and softer until the image fits.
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

}  // namespace

bool CaptureSupportScreenshot(SupportScreenshot* out, size_t max_bytes) {
  if (!out) return false;
  *out = {};
  const HRESULT com = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  const bool ok = Capture(out, max_bytes);  // COM objects are released here
  if (SUCCEEDED(com)) CoUninitialize();
  if (!ok) *out = {};
  return ok;
}

}  // namespace crossdesk
