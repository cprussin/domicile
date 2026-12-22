# SANE's `pnm` driver, which scans a picture file in place of paper, for the
# scene of the Scanner app. nixpkgs builds SANE without it. Here it is one
# flatbed, scanning /tmp/domicile-flatbed/<dpi>.ppm.
{ sane-backends }:
sane-backends.overrideAttrs (old: {
  pname = "sane-backend-pnm";
  env = (old.env or { }) // { BACKENDS = "pnm"; };
  postPatch = (old.postPatch or "") + ''
    substituteInPlace backend/pnm.c \
      --replace-fail '"Noname"' '"Flatbed"' \
      --replace-fail '"PNM file reader"' '"scanner"' \
      --replace-fail 'dev + 0, dev + 1' 'dev + 0' \
      --replace-fail '"/tmp/input.ppm"' '"/tmp/domicile-flatbed/75.ppm"' \
      --replace-fail 'res = *(SANE_Word *) value;' \
        'res = *(SANE_Word *) value; snprintf (filename, sizeof (filename), "/tmp/domicile-flatbed/%d.ppm", res);'
  '';
  # nixpkgs' step removes a file only its `net` driver installs.
  postInstall = "";
  # Its checks scan with the `test` driver.
  doInstallCheck = false;
})
