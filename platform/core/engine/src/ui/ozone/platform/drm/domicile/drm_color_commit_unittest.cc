// Copyright 2026 Connor Prussin
// SPDX-License-Identifier: MIT

#include <drm_fourcc.h>
#include <xf86drmMode.h>

#include <memory>
#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "base/files/file_path.h"
#include "base/memory/scoped_refptr.h"
#include "base/test/task_environment.h"
#include "base/time/time.h"
#include "testing/gtest/include/gtest/gtest.h"
#include "ui/display/types/display_color_management.h"
#include "ui/display/types/display_constants.h"
#include "ui/display/types/display_snapshot.h"
#include "ui/gfx/geometry/point.h"
#include "ui/gfx/geometry/size.h"
#include "ui/gfx/hdr_static_metadata.h"
#include "ui/gfx/linux/gbm_buffer.h"
#include "ui/gfx/linux/test/mock_gbm_device.h"
#include "ui/ozone/platform/drm/common/hardware_display_controller_info.h"
#include "ui/ozone/platform/drm/gpu/drm_display.h"
#include "ui/ozone/platform/drm/gpu/drm_framebuffer.h"
#include "ui/ozone/platform/drm/gpu/drm_gpu_util.h"
#include "ui/ozone/platform/drm/gpu/drm_overlay_plane.h"
#include "ui/ozone/platform/drm/gpu/fake_drm_device.h"
#include "ui/ozone/platform/drm/gpu/hardware_display_plane_manager.h"
#include "ui/ozone/platform/drm/gpu/page_flip_request.h"

namespace ui {
namespace {

const gfx::Size kBufferSize(2, 2);

// A night light's gamma, warm enough that no curve mistakes it for identity.
display::GammaAdjustment Warm() {
  display::GammaAdjustment warm;
  warm.curve = display::GammaCurve::MakeScale(1.0, 0.7, 0.4);
  return warm;
}

// One atomic CRTC with a gamma table, so a gamma change is a GAMMA_LUT blob
// rather than the legacy ramp (patch 0161).
class DrmColorCommitTest : public testing::Test {
 protected:
  // A DrmDevice is deleted on the sequence it was made on.
  base::test::SingleThreadTaskEnvironment task_environment_;

  void SetUp() override {
    drm_ = base::MakeRefCounted<FakeDrmDevice>(
        std::make_unique<MockGbmDevice>());
    drm_->ResetStateWithDefaultObjects(/*crtc_count=*/1,
                                       /*planes_per_crtc=*/1);
    crtc_id_ = drm_->crtc_property(0).id;
    drm_->AddProperty(crtc_id_, {.id = kCtmPropId, .value = 0});
    drm_->AddProperty(crtc_id_, {.id = kDegammaLutSizePropId, .value = 33});
    drm_->AddProperty(crtc_id_, {.id = kDegammaLutPropId, .value = 0});
    drm_->AddProperty(crtc_id_, {.id = kGammaLutSizePropId, .value = 33});
    drm_->AddProperty(crtc_id_, {.id = kGammaLutPropId, .value = 0});
    drm_->InitializeState(/*use_atomic=*/true);
  }

  void TearDown() override { drm_->ResetPlaneManagerForTesting(); }

  // The GAMMA_LUT blob the CRTC holds, 0 for none.
  uint64_t GammaLut() {
    DrmDevice::Property gamma{};
    ScopedDrmObjectPropertyPtr properties(
        drm_->GetObjectProperties(crtc_id_, DRM_MODE_OBJECT_CRTC));
    EXPECT_TRUE(
        GetDrmPropertyForName(drm_.get(), properties.get(), "GAMMA_LUT",
                              &gamma));
    return gamma.value;
  }

  // Puts a plane on the CRTC and commits it: a page flip, or with `test`,
  // the test commit that checks one. The kernel takes it only with `taken`.
  void Flip(bool test = false, bool taken = true) {
    DrmOverlayPlaneList planes;
    planes.push_back(DrmOverlayPlane::TestPlane(Buffer()));
    drm_->plane_manager()->BeginFrame(&state_);
    ASSERT_TRUE(drm_->plane_manager()->AssignOverlayPlanes(&state_, planes,
                                                           crtc_id_));
    drm_->set_commit_expectation(taken);
    ASSERT_EQ(drm_->plane_manager()->Commit(
                  &state_,
                  test ? nullptr
                       : base::MakeRefCounted<PageFlipRequest>(
                             base::TimeDelta()),
                  /*release_fence=*/nullptr),
              taken);
  }

  scoped_refptr<DrmFramebuffer> Buffer() {
    std::unique_ptr<GbmBuffer> buffer = drm_->gbm_device()->CreateBuffer(
        DRM_FORMAT_XRGB8888, kBufferSize, GBM_BO_USE_SCANOUT);
    return DrmFramebuffer::AddFramebuffer(drm_, buffer.get(), kBufferSize);
  }

  scoped_refptr<FakeDrmDevice> drm_;
  uint32_t crtc_id_ = 0;
  HardwareDisplayPlaneList state_;
};

// amdgpu takes a commit of a lit CRTC's gamma alone but keeps showing the old
// table until a modeset. KWin and Mutter send it with the next frame.
TEST_F(DrmColorCommitTest, ALitCrtcsGammaGoesWithTheNextPageFlip) {
  Flip();
  const int flipped = drm_->get_commit_count();

  drm_->plane_manager()->SetGammaAdjustment(crtc_id_, Warm());
  EXPECT_EQ(drm_->get_commit_count(), flipped);
  EXPECT_EQ(GammaLut(), 0u);

  Flip();
  EXPECT_EQ(drm_->get_commit_count(), flipped + 1);
  EXPECT_NE(GammaLut(), 0u);
}

// A test commit would use the change up, and the page flip it checks would
// go without.
TEST_F(DrmColorCommitTest, ATestCommitLeavesTheGammaForThePageFlip) {
  Flip();
  drm_->plane_manager()->SetGammaAdjustment(crtc_id_, Warm());

  Flip(/*test=*/true);
  EXPECT_EQ(GammaLut(), 0u);

  Flip();
  EXPECT_NE(GammaLut(), 0u);
}

// The kernel refuses a flip now and then, while an older one is pending. The
// change went with it, so the next flip carries it.
TEST_F(DrmColorCommitTest, ARefusedPageFlipLeavesTheGammaForTheNext) {
  Flip();
  drm_->plane_manager()->SetGammaAdjustment(crtc_id_, Warm());

  Flip(/*test=*/false, /*taken=*/false);
  EXPECT_EQ(GammaLut(), 0u);

  Flip();
  EXPECT_NE(GammaLut(), 0u);
}

// A commit on another console's display is refused too, and the flip that
// lights the CRTC again carries the change.
TEST_F(DrmColorCommitTest, ARefusedGammaCommitGoesWithTheNextPageFlip) {
  drm_->set_set_crtc_expectation(false);
  drm_->plane_manager()->SetGammaAdjustment(crtc_id_, Warm());
  EXPECT_EQ(GammaLut(), 0u);

  drm_->set_set_crtc_expectation(true);
  Flip();
  EXPECT_NE(GammaLut(), 0u);
}

// No plane, no page flip to wait for: the change is committed at once.
TEST_F(DrmColorCommitTest, ACrtcWithNoPlaneCommitsItsGammaAtOnce) {
  drm_->plane_manager()->SetGammaAdjustment(crtc_id_, Warm());
  EXPECT_EQ(drm_->get_commit_count(), 1);
  EXPECT_NE(GammaLut(), 0u);
}

constexpr uint32_t kColorspacePropId = 7000;
constexpr uint32_t kHdrMetadataPropId = 7001;
constexpr uint64_t kColorspaceDefault = 0;
constexpr uint64_t kColorspaceBt2020 = 9;

// A device whose connector keeps the properties set on it.
class ConnectorPropertiesDrmDevice : public FakeDrmDevice {
 public:
  using FakeDrmDevice::FakeDrmDevice;
  using FakeDrmDevice::GetProperty;

  ScopedDrmPropertyPtr GetProperty(drmModeConnector* connector,
                                   const char* name) const override {
    for (const DrmDevice::Property& property :
         connector_property(0).properties) {
      if (property_names().at(property.id) == name) {
        return GetProperty(property.id);
      }
    }
    return nullptr;
  }

  bool SetProperty(uint32_t connector_id,
                   uint32_t property_id,
                   uint64_t value) override {
    ++sets;
    return SetObjectProperty(connector_id, DRM_MODE_OBJECT_CONNECTOR,
                             property_id, value);
  }

  int sets = 0;

 private:
  ~ConnectorPropertiesDrmDevice() override = default;
};

// A display's Colorspace and HDR_OUTPUT_METADATA, over the `DrmDisplay`s a
// connector has in turn: each reading of the displays makes a new one.
class DrmDisplayColorTest : public testing::Test {
 protected:
  // A DrmDevice is deleted on the sequence it was made on.
  base::test::SingleThreadTaskEnvironment task_environment_;

  void SetUp() override {
    drm_ = base::MakeRefCounted<ConnectorPropertiesDrmDevice>(
        std::make_unique<MockGbmDevice>());
    FakeDrmDevice::FakeDrmState& state = drm_->ResetStateWithDefaultObjects(
        /*crtc_count=*/1, /*planes_per_crtc=*/1);
    state.property_names[kColorspacePropId] = "Colorspace";
    state.property_names[kHdrMetadataPropId] = "HDR_OUTPUT_METADATA";
    drm_->SetPossibleValuesForEnumProperty(
        kColorspacePropId,
        {{kColorspaceDefault, "Default"}, {kColorspaceBt2020, "BT2020_RGB"}});
    connector_id_ = drm_->connector_property(0).id;
    drm_->AddProperty(connector_id_, {.id = kColorspacePropId, .value = 0});
    drm_->AddProperty(connector_id_, {.id = kHdrMetadataPropId, .value = 0});
    drm_->InitializeState(/*use_atomic=*/true);
  }

  void TearDown() override { drm_->ResetPlaneManagerForTesting(); }

  // The display a reading of the connector makes, in place of one that was
  // driven in HDR if `was_hdr`.
  std::unique_ptr<DrmDisplay> Read(bool was_hdr, bool takes_pq = true) {
    display::DisplaySnapshot::ColorInfo color;
    if (takes_pq) {
      color.hdr_static_metadata.emplace(
          1000, 400, 0.01,
          gfx::HDRStaticMetadata::EotfMask(
              {gfx::HDRStaticMetadata::Eotf::kPq}));
    }
    const display::DisplaySnapshot snapshot(
        /*display_id=*/1, /*port_display_id=*/1, /*edid_display_id=*/1,
        /*connector_index=*/0, gfx::Point(), gfx::Size(),
        display::DISPLAY_CONNECTION_TYPE_DISPLAYPORT, connector_id_,
        /*path_topology=*/{}, /*is_aspect_preserving_scaling=*/false,
        /*has_overscan=*/false, display::kNotSupported,
        /*has_content_protection_key=*/false, color, /*display_name=*/"",
        base::FilePath(), /*modes=*/{}, display::PanelOrientation::kNormal,
        /*edid=*/{}, /*current_mode=*/nullptr, /*native_mode=*/nullptr,
        /*product_code=*/0, /*year_of_manufacture=*/2026,
        /*maximum_cursor_size=*/gfx::Size(),
        display::VariableRefreshRateState::kVrrNotCapable,
        display::DrmFormatsAndModifiers());
    HardwareDisplayControllerInfo info(drm_->GetConnector(connector_id_),
                                       drm_->GetCrtc(drm_->crtc_property(0).id),
                                       /*index=*/0,
                                       /*edid_parser=*/std::nullopt);
    return std::make_unique<DrmDisplay>(drm_, &info, snapshot, was_hdr);
  }

  uint64_t Value(uint32_t property_id) {
    for (const DrmDevice::Property& property :
         drm_->connector_property(0).properties) {
      if (property.id == property_id) {
        return property.value;
      }
    }
    ADD_FAILURE() << "no property " << property_id;
    return 0;
  }

  scoped_refptr<ConnectorPropertiesDrmDevice> drm_;
  uint32_t connector_id_ = 0;
};

// The displays are read again on every hotplug, and a reading that changes no
// mode is followed by no modeset to ask for HDR again.
TEST_F(DrmDisplayColorTest, AnHdrDisplayReadAgainStaysInHdr) {
  std::unique_ptr<DrmDisplay> display = Read(/*was_hdr=*/false);
  EXPECT_FALSE(display->domicile_hdr());
  ASSERT_TRUE(display->DomicileSetHdr(true));
  EXPECT_EQ(Value(kColorspacePropId), kColorspaceBt2020);
  EXPECT_NE(Value(kHdrMetadataPropId), 0u);

  display = Read(display->domicile_hdr());
  EXPECT_TRUE(display->domicile_hdr());
  EXPECT_EQ(Value(kColorspacePropId), kColorspaceBt2020);
  EXPECT_NE(Value(kHdrMetadataPropId), 0u);
}

// Another monitor can be on the connector by the next reading.
TEST_F(DrmDisplayColorTest, ADisplayThatTakesNoPqIsReadInSdr) {
  Read(/*was_hdr=*/false)->DomicileSetHdr(true);

  EXPECT_FALSE(Read(/*was_hdr=*/true, /*takes_pq=*/false)->domicile_hdr());
  EXPECT_EQ(Value(kColorspacePropId), kColorspaceDefault);
  EXPECT_EQ(Value(kHdrMetadataPropId), 0u);
}

// A display keeps the connector as it was read, which says nothing of what has
// been set since.
TEST_F(DrmDisplayColorTest, LeavingHdrPutsBothPropertiesBack) {
  std::unique_ptr<DrmDisplay> display = Read(/*was_hdr=*/false);
  ASSERT_TRUE(display->DomicileSetHdr(true));
  ASSERT_TRUE(display->DomicileSetHdr(false));
  EXPECT_EQ(Value(kColorspacePropId), kColorspaceDefault);
  EXPECT_EQ(Value(kHdrMetadataPropId), 0u);
}

// Setting a connector's property is a commit, which waits for a vblank.
TEST_F(DrmDisplayColorTest, ReadingAnSdrDisplaySetsNothing) {
  Read(/*was_hdr=*/false);
  EXPECT_EQ(drm_->sets, 0);
}

}  // namespace
}  // namespace ui
