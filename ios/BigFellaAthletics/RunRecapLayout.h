#import <UIKit/UIKit.h>

// 9:16 throughout the native pipeline. Keep video at 720p to bound export
// memory on older devices; still-image recaps are exported at 1080 x 1920.
static const CGFloat BFRecapWidth = 720;
static const CGFloat BFRecapHeight = 1280;
static const CGFloat BFRecapSnapshotScale = 1.5; // 1080 x 1920; avoid oversized flyover tile requests
static const CGFloat BFRecapStatsTop = 900;
static inline CGRect BFRecapRouteFrame(void) { return CGRectMake(60, 280, 600, 550); }

// Aspect-fill in destination coordinates, including rotated/mirrored sources.
// Never stretch landscape/square footage or apply orientation twice.
static inline CGAffineTransform BFRecapAspectFillTransform(CGSize natural, CGAffineTransform orientation) {
  CGRect oriented = CGRectApplyAffineTransform((CGRect){CGPointZero, natural}, orientation);
  CGFloat scale = MAX(BFRecapWidth / fabs(oriented.size.width), BFRecapHeight / fabs(oriented.size.height));
  CGFloat x = (BFRecapWidth - fabs(oriented.size.width) * scale) / 2;
  CGFloat y = (BFRecapHeight - fabs(oriented.size.height) * scale) / 2;
  return CGAffineTransformMake(orientation.a * scale, orientation.b * scale,
    orientation.c * scale, orientation.d * scale,
    (orientation.tx - oriented.origin.x) * scale + x,
    (orientation.ty - oriented.origin.y) * scale + y);
}
