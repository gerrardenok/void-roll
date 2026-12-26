#import "VRSceneView.h"

#import <Metal/Metal.h>
#import <QuartzCore/CAMetalLayer.h>
#import <react/renderer/components/VoidRollNativeSpec/ComponentDescriptors.h>
#import <react/renderer/components/VoidRollNativeSpec/Props.h>

#include "../cpp/gpu/SceneHost.h"

using namespace facebook::react;

@interface VRMetalView : UIView
@end

@implementation VRMetalView

+ (Class)layerClass
{
  return [CAMetalLayer class];
}

@end

@implementation VRSceneView {
  VRMetalView *_metal;
  BOOL _attached;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<VoidRollSceneViewComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = std::make_shared<const VoidRollSceneViewProps>();
    _metal = [[VRMetalView alloc] initWithFrame:self.bounds];
    _metal.userInteractionEnabled = NO;
    CAMetalLayer *layer = (CAMetalLayer *)_metal.layer;
    layer.device = MTLCreateSystemDefaultDevice();
    layer.pixelFormat = MTLPixelFormatBGRA8Unorm;
    layer.framebufferOnly = YES;
    layer.opaque = YES;
    self.contentView = _metal;
  }
  return self;
}

- (void)layoutSubviews
{
  [super layoutSubviews];
  [self attachToThread];
}

- (void)didMoveToWindow
{
  [super didMoveToWindow];
  [self attachToThread];
}

- (void)attachToThread
{
  const BOOL wanted = self.window != nil && self.bounds.size.width > 0 && self.bounds.size.height > 0;
  if (wanted) {
    CAMetalLayer *layer = (CAMetalLayer *)_metal.layer;
    const CGFloat scale = self.window.screen.scale;
    layer.contentsScale = scale;
    const CGSize size = CGSizeMake(round(self.bounds.size.width * scale), round(self.bounds.size.height * scale));
    if (!CGSizeEqualToSize(layer.drawableSize, size)) layer.drawableSize = size;
  }
  if (wanted == _attached) return;
  _attached = wanted;
  voidroll::gpu::SceneHost::instance().setWindow(wanted ? (__bridge void *)_metal.layer : nullptr);
}

- (void)dealloc
{
  if (_attached) voidroll::gpu::SceneHost::instance().setWindow(nullptr);
}

@end
