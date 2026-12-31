import { MemoryRepository } from './memory-repository.ts'
import { runRepositoryContractTests } from './repository.contract.ts'

runRepositoryContractTests('memory', () => new MemoryRepository())
