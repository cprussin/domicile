{ pkgs, ttyDesktopTest, ... }:
ttyDesktopTest {
  name = "diag-fallback-kill";
  script = ./kill-full.py;
  extraPythonPackages = python: [ python.pillow ];
  desktop = "simple";
  environment = {
    DOMICILE_SOFTWARE_COMPOSITING = "no";
    DOMICILE_ENGINE_ARGS = "--log-level=0 --vmodule=*frame_sink_broker*=3,*shared_image_stub*=1,*ozone*=1,*domicile*=1,*viz*=1";
    RUST_LOG = "domicile_compositor=debug";
  };
  machine = {
    environment.systemPackages = [ pkgs.foot pkgs.gdb ];
    systemd.coredump.enable = true;
  };
}
