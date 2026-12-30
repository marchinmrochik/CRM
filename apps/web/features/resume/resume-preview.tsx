import type { ProfileContent, ResumeContent } from '../../lib/resume';

export function ResumePreview({
  profile,
  content,
}: {
  profile: ProfileContent;
  content: ResumeContent;
}) {
  const headings = {
    summary: 'Summary',
    skill: 'Skills',
    experience: 'Experience',
    achievement: 'Achievements',
    project: 'Projects',
    education: 'Education',
    language: 'Languages',
  };
  return (
    <article className="resume-paper">
      <h2>{profile.name}</h2>
      <p className="resume-headline">{content.headline}</p>
      <p className="resume-contact">
        {[profile.email, profile.phone, profile.location, profile.website]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {content.blocks.map((b, index) => (
        <section key={b.factId}>
          {(index === 0 || content.blocks[index - 1].kind !== b.kind) && (
            <h3>{headings[b.kind]}</h3>
          )}
          <strong>{b.title}</strong>
          {b.context && <small>{b.context}</small>}
          <p>{b.text}</p>
        </section>
      ))}
    </article>
  );
}
