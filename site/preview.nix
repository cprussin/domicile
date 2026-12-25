# `nix run github:cprussin/domicile/<ref>#site-preview`: `scripts/preview.sh`
# on <ref>'s source, which builds the site and serves it on
# http://localhost:3000 (`PORT`).
{ pkgs, self, bunAsNode }:
pkgs.writeShellApplication {
  name = "site-preview";
  runtimeInputs = [ pkgs.bun bunAsNode pkgs.coreutils pkgs.findutils pkgs.git ];
  text = ''
    export SITE_SOURCE=${self}
    export SITE_COMMIT=${self.rev or ""}
    PREVIEW_MEDIA=${./scripts/preview-media.sh}
  '' + builtins.readFile ./scripts/preview.sh;
}
