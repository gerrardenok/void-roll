#import "VRGameDevice.h"

#import <CoreMotion/CoreMotion.h>
#import <GameKit/GameKit.h>
#import <React/RCTUtils.h>
#import <UIKit/UIKit.h>
#import <unistd.h>

static const double kGravity = 9.81;
static const NSTimeInterval kMotionInterval = 1.0 / 60;

@implementation VRGameDevice {
  CMMotionManager *_motion;
}

+ (NSString *)moduleName
{
  return @"VoidRollGameDevice";
}

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (instancetype)init
{
  if (self = [super init]) {
    _motion = [CMMotionManager new];
    _motion.deviceMotionUpdateInterval = kMotionInterval;
  }
  return self;
}

- (void)invalidate
{
  [_motion stopDeviceMotionUpdates];
}

- (NSNumber *)isMotionAvailable
{
  return @(_motion.deviceMotionAvailable);
}

- (void)startMotion
{
  if (!_motion.deviceMotionAvailable || _motion.deviceMotionActive) {
    return;
  }
  __weak __typeof(self) weakSelf = self;
  [_motion startDeviceMotionUpdatesToQueue:[NSOperationQueue mainQueue]
                               withHandler:^(CMDeviceMotion *data, NSError *error) {
                                 if (data != nil) {
                                   [weakSelf sendMotion:data];
                                 }
                               }];
}

- (void)sendMotion:(CMDeviceMotion *)data
{
  // Gravity points down here, and the signs of the acceleration are opposite to Android.
  const CMAcceleration g = data.gravity;
  const CMAcceleration a = data.userAcceleration;
  const double lift = (a.x * g.x + a.y * g.y + a.z * g.z) * kGravity;
  [self emitOnMotion:@{
    @"x" : @(-g.x),
    @"y" : @(-g.y),
    @"z" : @(-g.z),
    @"lift" : @(lift),
    @"time" : @(data.timestamp),
  }];
}

- (void)stopMotion
{
  [_motion stopDeviceMotionUpdates];
}

- (void)haptic:(double)strength
{
  dispatch_async(dispatch_get_main_queue(), ^{
    UIImpactFeedbackStyle style = UIImpactFeedbackStyleLight;
    if (strength >= 2) {
      style = UIImpactFeedbackStyleHeavy;
    } else if (strength >= 1) {
      style = UIImpactFeedbackStyleMedium;
    }
    [[[UIImpactFeedbackGenerator alloc] initWithStyle:style] impactOccurred];
  });
}

- (void)setKeepAwake:(BOOL)enabled
{
  dispatch_async(dispatch_get_main_queue(), ^{
    UIApplication.sharedApplication.idleTimerDisabled = enabled;
  });
}

- (void)exitApp
{
  dispatch_async(dispatch_get_main_queue(), ^{
    // Not exit(): it would destroy C++ objects that the JavaScript thread still uses.
    _exit(0);
  });
}

- (NSString *)createUuid
{
  return NSUUID.UUID.UUIDString.lowercaseString;
}

- (NSNumber *)isGameAccountAvailable
{
  return @YES;
}

- (void)signInToGameAccount:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    GKLocalPlayer *player = GKLocalPlayer.localPlayer;
    if (player.isAuthenticated) {
      resolve(player.displayName);
      return;
    }
    // Game Center may call the handler again when the player comes back to the app.
    __block BOOL settled = NO;
    player.authenticateHandler = ^(UIViewController *controller, NSError *error) {
      if (settled) {
        return;
      }
      if (controller != nil) {
        [RCTPresentedViewController() presentViewController:controller animated:YES completion:nil];
        return;
      }
      settled = YES;
      if (GKLocalPlayer.localPlayer.isAuthenticated) {
        resolve(GKLocalPlayer.localPlayer.displayName);
      } else {
        reject(@"E_GAME_ACCOUNT", error.localizedDescription ?: @"Game Center is not available", error);
      }
    };
  });
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeGameDeviceSpecJSI>(params);
}

@end
