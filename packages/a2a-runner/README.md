# @onyou668/a2a-runner

将单次文本任务交给本机执行器。基于官方 A2A 1.0 SDK 和回环 HTTP，访问凭证只交给启动方。适合受信任的父子进程，不依赖 DSH。每个服务绑定一次执行，执行器负责响应 AbortSignal。

~~~js
import { listen, delegate } from '@onyou668/a2a-runner'
const server = await listen('echo', async (text, signal) => text)
try {
  console.log(await delegate(server.address, 'hello', AbortSignal.timeout(3000)))
} finally {
  await server.close()
}
~~~

服务启动时绑定随机本地端口，销毁时清理内存任务。任务输入只传文本，工作区和权限由执行器预先指定。
