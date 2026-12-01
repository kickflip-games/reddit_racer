# Daily course selection and compatibility

The normal current recipe is the shipped `linked-circuits-v8` generator, including
its existing quick recovery and retained V6/V7 readers. Word-seed practice continues
to use that generator. All existing daily records are immutable: the server reads
the saved canonical geometry and versions before considering generation.

The proposed [mixed daily rotation](mixed-daily-rotation.md) adds a deliberate UTC
week containing normal, cloverleaf, ridge-switchbacks, accordion, figure-eight and
lobe-and-hook days. It is off by default and starts only on the next UTC day after
its installation setting is observed enabled. There is no fixed December 2
activation. Today, already-created dates, posts and standings are never replaced.

Each scheduled family uses bounded seeded generation and a checked same-family
reserve. Record creation independently revalidates the canonical geometry and
replay. If all approved streams fail, no unsafe course is published. Stored route,
quality, simulation and handling identities remain part of the challenge hash.

Earlier [playground](experimental-course-evaluation.md) and
[hybrid](hybrid-curve-evaluation.md) evaluations document local prototypes. They do
not mean every prototype is in ranked rotation. See the mixed-rotation note for
quality exclusions, final evidence, activation and rollback requirements.
