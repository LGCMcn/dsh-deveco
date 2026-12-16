# Notice

`dsh-deveco` is a DeepSeek Harness (DSH) conversion of
[`wenyinos/opencode-deveco`](https://github.com/wenyinos/opencode-deveco),
version 1.5.5 (Apache-2.0).

The DevEco proxy, OAuth flow, model discovery, protocol normalization and their
tests originate from that project. This repository adds the DSH bundle entry,
the DSH LLM adapter, DSH model metadata on `/v2/models`, the optional
OpenAI-compatible `/v1` gateway, plugin metadata and DSH-specific
documentation. The original `LICENSE` is retained unchanged.

The DSH plugin does not bundle or redistribute Huawei DevEco Code binaries or
model weights. It talks to the same public DevEco Code endpoints as the
upstream project.
