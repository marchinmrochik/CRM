import { contentSchema, profileSchema } from './resume.domain';
import { renderResume } from './resume.pdf';

process.once('message', async (input: { profile: unknown; content: unknown }) => {
  try {
    const bytes = await renderResume(
      profileSchema.parse(input.profile),
      contentSchema.parse(input.content),
    );
    process.send?.({ pdf: bytes.toString('base64') });
  } catch {
    process.send?.({});
  } finally {
    process.disconnect?.();
  }
});
