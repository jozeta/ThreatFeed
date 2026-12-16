import { describe, expect, it } from 'vitest';
import { displayImageUrl, isRemoteUrl, smallerImageUrl } from './images';

describe('smallerImageUrl', () => {
  it('leaves unknown hosts and odd input unchanged', () => {
    const url = 'https://www.example.com/wp-content/uploads/2026/12/photo.jpg?w=1600';
    expect(smallerImageUrl(url, 800)).toBe(url);
    expect(smallerImageUrl('https://gizmodo.com/app/uploads/2026/11/a-1280x853.jpg', 640)).toBe('https://gizmodo.com/app/uploads/2026/11/a-1280x853.jpg');
    expect(smallerImageUrl('not a url', 800)).toBe('not a url');
    expect(smallerImageUrl('', 800)).toBe('');
    expect(smallerImageUrl('javascript:alert(1)', 800)).toBe('javascript:alert(1)');
  });

  it('decodes HTML-escaped ampersands, which otherwise turn the query into a fragment', () => {
    expect(smallerImageUrl('https://cdn.example.org/a.jpg?quality=82&#038;strip=all', 800))
      .toBe('https://cdn.example.org/a.jpg?quality=82&strip=all');
    expect(smallerImageUrl('https://cdn.example.org/a.jpg?a=1&amp;b=2', 800)).toBe('https://cdn.example.org/a.jpg?a=1&b=2');
  });

  it('sets w on WordPress VIP hosts (The Verge, 9to5, Electrek)', () => {
    expect(smallerImageUrl('https://platform.theverge.com/wp-content/uploads/sites/2/2026/12/x.jpg?quality=90&#038;strip=all&#038;crop=0,0,100,100', 800))
      .toBe('https://platform.theverge.com/wp-content/uploads/sites/2/2026/12/x.jpg?quality=90&strip=all&crop=0,0,100,100&w=800');
    expect(smallerImageUrl('https://9to5mac.com/wp-content/uploads/sites/6/2026/12/a.webp?w=1600', 640))
      .toBe('https://9to5mac.com/wp-content/uploads/sites/6/2026/12/a.webp?w=640');
    expect(smallerImageUrl('https://electrek.co/wp-content/uploads/sites/3/2026/07/a.jpeg?quality=82&#038;strip=all&#038;w=1400', 800))
      .toBe('https://electrek.co/wp-content/uploads/sites/3/2026/07/a.jpeg?quality=82&strip=all&w=800');
  });

  it('never asks for a larger image than the feed gave', () => {
    expect(smallerImageUrl('https://www.malwarebytes.com/wp-content/uploads/sites/2/a.png?w=480', 800))
      .toBe('https://www.malwarebytes.com/wp-content/uploads/sites/2/a.png?w=480');
    expect(smallerImageUrl('https://cdn.mos.cms.futurecdn.net/abc-400-80.jpg', 800)).toBe('https://cdn.mos.cms.futurecdn.net/abc-400-80.jpg');
  });

  it('only rewrites WordPress uploads on those hosts', () => {
    expect(smallerImageUrl('https://9to5mac.com/feed/logo.png', 640)).toBe('https://9to5mac.com/feed/logo.png');
  });

  it('adds quality and w on Foundry sites (CSO Online, Macworld)', () => {
    expect(smallerImageUrl('https://www.macworld.com/wp-content/uploads/2026/12/a.png', 800))
      .toBe('https://www.macworld.com/wp-content/uploads/2026/12/a.png?quality=50&strip=all&w=800');
    expect(smallerImageUrl('https://www.csoonline.com/wp-content/uploads/2026/10/a.jpg?quality=50&strip=all', 640))
      .toBe('https://www.csoonline.com/wp-content/uploads/2026/10/a.jpg?quality=50&strip=all&w=640');
  });

  it('Jetpack Photon (i0.wp.com): keeps a small resize, replaces a large one', () => {
    expect(smallerImageUrl('https://i0.wp.com/cdn.dtmg.xyz/uploads/a.jpg?resize=440%2C292&ssl=1', 800))
      .toBe('https://i0.wp.com/cdn.dtmg.xyz/uploads/a.jpg?resize=440%2C292&ssl=1');
    expect(smallerImageUrl('https://i2.wp.com/example.com/a.jpg?resize=1600%2C900&ssl=1', 800))
      .toBe('https://i2.wp.com/example.com/a.jpg?ssl=1&w=800');
    expect(smallerImageUrl('https://i1.wp.com/example.com/a.jpg?ssl=1', 640)).toBe('https://i1.wp.com/example.com/a.jpg?ssl=1&w=640');
  });

  it('Valnet sites (How-To Geek, XDA) take w', () => {
    expect(smallerImageUrl('https://static0.howtogeekimages.com/wordpress/wp-content/uploads/wm/2026/12/a.png', 800))
      .toBe('https://static0.howtogeekimages.com/wordpress/wp-content/uploads/wm/2026/12/a.png?w=800');
    expect(smallerImageUrl('https://static0.xdaimages.com/wordpress/wp-content/uploads/a.jpeg', 640))
      .toBe('https://static0.xdaimages.com/wordpress/wp-content/uploads/a.jpeg?w=640');
  });

  it('Future plc CDN: rewrites the width in the file name', () => {
    expect(smallerImageUrl('https://cdn.mos.cms.futurecdn.net/P3EHXj4Lw4CYNNxDdtpLBA-1920-80.jpg', 800))
      .toBe('https://cdn.mos.cms.futurecdn.net/P3EHXj4Lw4CYNNxDdtpLBA-800-80.jpg');
  });

  it('Feber: picks the smallest published size at least the target', () => {
    expect(smallerImageUrl('https://img.feber.se/article_images/67/85/01/678501_980.jpg', 600))
      .toBe('https://img.feber.se/article_images/67/85/01/678501_640.jpg');
    expect(smallerImageUrl('https://img.feber.se/article_images/67/85/01/678501_980.jpg', 1200))
      .toBe('https://img.feber.se/article_images/67/85/01/678501_980.jpg');
  });

  it('width= query on The Register, Contentstack, Builder.io and Recorded Future', () => {
    expect(smallerImageUrl('https://image.theregister.com/?imageId=253100&width=800', 640))
      .toBe('https://image.theregister.com/?imageId=253100&width=640');
    expect(smallerImageUrl('https://images.contentstack.io/v3/assets/b/c/d/a.jpg', 800))
      .toBe('https://images.contentstack.io/v3/assets/b/c/d/a.jpg?width=800');
    expect(smallerImageUrl('https://eu-images.contentstack.com/v3/assets/b/a.jpg?width=720&quality=80&disable=upscale', 800))
      .toBe('https://eu-images.contentstack.com/v3/assets/b/a.jpg?width=720&quality=80&disable=upscale');
    expect(smallerImageUrl('https://cdn.builder.io/api/v1/image/assets%2Fabc%2Fdef', 800))
      .toBe('https://cdn.builder.io/api/v1/image/assets%2Fabc%2Fdef?width=800');
    expect(smallerImageUrl('https://www.recordedfuture.com/blog/media_1.png?width=1200&format=pjpg&optimize=medium', 800))
      .toBe('https://www.recordedfuture.com/blog/media_1.png?width=800&format=pjpg&optimize=medium');
    // Recorded Future images without a width are left alone (the parameter set is theirs)
    expect(smallerImageUrl('https://www.recordedfuture.com/blog/media_1.png', 800)).toBe('https://www.recordedfuture.com/blog/media_1.png');
  });

  it('DatoCMS (imgix) takes w', () => {
    expect(smallerImageUrl('https://www.datocms-assets.com/75231/1797267559-a.jpeg', 800))
      .toBe('https://www.datocms-assets.com/75231/1797267559-a.jpeg?w=800');
  });

  it('Blogger: rewrites an s1600 / w1200 size segment', () => {
    expect(smallerImageUrl('https://blogger.googleusercontent.com/img/b/R29v/AVvX/s1600/bex.jpg', 800))
      .toBe('https://blogger.googleusercontent.com/img/b/R29v/AVvX/w800/bex.jpg');
    expect(smallerImageUrl('https://blogger.googleusercontent.com/img/b/R29v/AVvX/w1200-h630-p-k-no-nu/bex.jpg', 800))
      .toBe('https://blogger.googleusercontent.com/img/b/R29v/AVvX/w1200-h630-p-k-no-nu/bex.jpg');
    expect(smallerImageUrl('https://blogger.googleusercontent.com/img/b/R29v/AVvX/s320/bex.jpg', 800))
      .toBe('https://blogger.googleusercontent.com/img/b/R29v/AVvX/s320/bex.jpg');
  });

  it('Wired: master/pass becomes a width-limited rendition', () => {
    expect(smallerImageUrl('https://media.wired.com/photos/6b21/master/pass/GettyImages-1.jpg', 800))
      .toBe('https://media.wired.com/photos/6b21/master/w_800,c_limit/GettyImages-1.jpg');
  });

  it('Ghost(Pro) storage: adds a size/wN segment', () => {
    expect(smallerImageUrl('https://storage.ghost.io/c/af/a0/x/content/images/2026/12/a.png', 640))
      .toBe('https://storage.ghost.io/c/af/a0/x/content/images/size/w640/2026/12/a.png');
    const sized = 'https://storage.ghost.io/c/af/a0/x/content/images/size/w300/2026/12/a.png';
    expect(smallerImageUrl(sized, 640)).toBe(sized);
  });
});

describe('isRemoteUrl', () => {
  const origin = 'https://jozeta.github.io';
  it('treats other hosts as remote and own-origin, relative and inline URLs as local', () => {
    expect(isRemoteUrl('https://cdn.example.com/a.jpg', origin)).toBe(true);
    expect(isRemoteUrl('http://jozeta.github.io/a.jpg', origin)).toBe(true); // other scheme, other origin
    expect(isRemoteUrl('//cdn.example.com/a.jpg', origin)).toBe(true);
    expect(isRemoteUrl('https://jozeta.github.io/ThreatFeed/icon.svg', origin)).toBe(false);
    expect(isRemoteUrl('/ThreatFeed/icon.svg', origin)).toBe(false);
    expect(isRemoteUrl('data:image/png;base64,AAAA', origin)).toBe(false);
  });
  it('treats unparseable URLs as remote (fail closed)', () => {
    expect(isRemoteUrl('http://[bad', origin)).toBe(true);
  });
});

describe('displayImageUrl', () => {
  const origin = 'https://jozeta.github.io';
  it('returns a smaller URL normally', () => {
    expect(displayImageUrl('https://cdn.mos.cms.futurecdn.net/a-1920-80.jpg', 640, false, origin)).toBe('https://cdn.mos.cms.futurecdn.net/a-640-80.jpg');
  });
  it('returns undefined for remote images when remote images are off', () => {
    expect(displayImageUrl('https://cdn.mos.cms.futurecdn.net/a-1920-80.jpg', 640, true, origin)).toBeUndefined();
  });
  it('still shows same-origin images when remote images are off', () => {
    expect(displayImageUrl('https://jozeta.github.io/ThreatFeed/x.png', 640, true, origin)).toBe('https://jozeta.github.io/ThreatFeed/x.png');
  });
  it('returns undefined for no image', () => {
    expect(displayImageUrl(undefined, 640, false, origin)).toBeUndefined();
    expect(displayImageUrl('', 640, false, origin)).toBeUndefined();
  });
});
