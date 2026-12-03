#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(TreadmillWatchBridge, NSObject)
RCT_EXTERN_METHOD(snapshot:(NSString *)runId resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(connect:(NSString *)runId resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(setPaused:(NSString *)runId paused:(BOOL)paused)
RCT_EXTERN_METHOD(stop)
@end
