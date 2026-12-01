import { TestBed } from '@angular/core/testing';
import { EntityAvatarComponent } from './entity-avatar.component';

/** Avatar links are short-lived signed URLs: an expired one must not render as a broken image. */
describe('EntityAvatarComponent', () => {
  const make = (src: string | null) => {
    TestBed.configureTestingModule({ imports: [EntityAvatarComponent] });
    const f = TestBed.createComponent(EntityAvatarComponent);
    f.componentRef.setInput('name', 'Asha Rao');
    f.componentRef.setInput('src', src);
    f.detectChanges();
    return f;
  };

  it('shows the photo while the link works', () => {
    const f = make('https://s3.example/resident/r-1/avatar/a.png?X-Amz-Signature=x');
    expect(f.nativeElement.querySelector('img')).not.toBeNull();
  });

  it('falls back to initials when the signed link fails (e.g. expired)', () => {
    const f = make('https://s3.example/resident/r-1/avatar/a.png?X-Amz-Signature=old');
    f.nativeElement.querySelector('img').dispatchEvent(new Event('error'));
    f.detectChanges();
    expect(f.nativeElement.querySelector('img')).toBeNull();
    expect(f.nativeElement.textContent).toContain('AR');
  });

  it('a fresh link shows the photo again', () => {
    const f = make('https://s3.example/a.png?X-Amz-Signature=old');
    f.nativeElement.querySelector('img').dispatchEvent(new Event('error'));
    f.detectChanges();
    f.componentRef.setInput('src', 'https://s3.example/a.png?X-Amz-Signature=new');
    f.detectChanges();
    expect(f.nativeElement.querySelector('img')).not.toBeNull();
  });
});
